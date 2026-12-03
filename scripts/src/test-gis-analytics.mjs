// Isolated owned fixtures; never edits existing poles or complaints.
// pnpm --filter @workspace/scripts exec tsx src/test-gis-analytics.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";
import { gisQuery, projectGisRows, reportingWindow, validCoordinates } from "../../artifacts/api-server/src/lib/gis-analytics.ts";
const run = randomUUID().slice(0, 8);
const ward = `GIS fixture ${run}`;
const base = "http://localhost:80/api";
const fixtureFile = "/tmp/gis-analytics-browser-fixture.json";
const poleIds = [];
let cookie = "";
let checks = 0;
const check = (test, message) => { assert.ok(test, message); checks++; };
const api = (path, options = {}) => fetch(base + path, { ...options, headers: { ...(cookie ? { cookie } : {}), ...options.headers } });
const json = async path => {
  const response = await api(path);
  assert.equal(response.status, 200, `${path}: ${await response.clone().text()}`);
  return response.json();
};
async function cleanup(ids) {
  await pool.query("DELETE FROM complaints WHERE pole_id=ANY($1::int[])", [ids]);
  await pool.query("DELETE FROM light_poles WHERE id=ANY($1::int[])", [ids]);
}
try {
  if (process.argv.includes("--cleanup-browser")) {
    const saved = JSON.parse(await readFile(fixtureFile, "utf8"));
    await cleanup(saved.poleIds); await unlink(fixtureFile);
    console.log("Removed owned GIS browser fixtures.");
  } else {
    for (const path of ["/admin/gis", "/admin/gis/options", "/admin/analytics"]) {
      const r = await api(path);
      check(r.status === 401 && r.headers.get("cache-control")?.includes("no-store"), "anonymous reads denied and private");
    }
    const login = await api("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@lighttrack.demo", password: "Admin@123", rememberMe: false }) });
    assert.equal(login.status, 200);
    cookie = login.headers.getSetCookie().findLast(s => /^lighttrack_session=[a-f0-9]/.test(s)).split(";")[0];
    const admin = await json("/auth/me");
    for (let i = 0; i < 16; i++) {
      const { rows: [p] } = await pool.query(`INSERT INTO light_poles
        (zone,ward,street,address,latitude,longitude,installation_date,operational_status,is_demo,deleted_at)
        VALUES($1,$2,$3,'Fictional GIS test address',$4,$5,'2026-01-01',$6,true,$7) RETURNING id,pole_code`,
      [ward, i === 14 ? ward + " tie" : ward, i === 13 ? "Other fixture street" : "Fixture street",
        18.93 + i * .001, 72.82 + i * .001, i === 13 ? "Inactive" : "Active", i === 15 ? new Date() : null]);
      poleIds.push(p.id);
      p.code = p.pole_code;
    }
    const poleRows = (await pool.query("SELECT id,pole_code FROM light_poles WHERE id=ANY($1::int[]) ORDER BY id", [poleIds])).rows;
    const add = async (i, priority, status = "Open", category = "Light Not Working", created = "2026-06-05T12:00:00Z") => {
      await pool.query(`INSERT INTO complaints(pole_id,category,priority,status,remarks,citizen_name,mobile,
        idempotency_key,payload_hash,created_at,resolved_at,resolved_by)
        VALUES($1,$2,$3,$4,'Private fixture remarks','Private fixture citizen','9876543210',$5,$6,$7,$8,$9)`,
      [poleIds[i], category, priority, status, randomUUID(), "a".repeat(64), created,
        status === "Resolved" ? new Date(created) : null, status === "Resolved" ? admin.id : null]);
    };
    // Index 0 and 10–13 have no complaints. All marker precedence cases.
    await add(1, "Low"); await add(2, "Medium", "In Progress");
    await add(3, "High"); await add(4, "Emergency", "In Progress");
    await add(5, "Emergency", "Resolved"); await add(5, "Low");
    await add(6, "Low", "Resolved");
    await add(7, "Emergency"); await add(7, "Low", "Resolved", "Other", "2026-06-05T13:00:00Z");
    await add(8, "High", "Open", "Exposed Wiring");
    await add(8, "Low", "In Progress", "Other");
    // Latest same timestamp uses higher ID, independently of highest urgency.
    await add(9, "High"); await add(9, "Medium", "In Progress");
    await add(14, "Medium", "Resolved");
    await add(15, "Emergency"); // archived inventory, retained complaint
    await add(14, "Low", "Open", "Dim Light", "2026-06-04T23:59:59.999Z");
    await add(14, "Low", "Open", "Dim Light", "2026-06-06T00:00:00Z");
    const mapPath = "/admin/gis?" + new URLSearchParams({ zone: ward });
    const map = await json(mapPath);
    check(map.items.length === 15 && map.matchingCount === 15 && map.omittedCount === 0, "complete >inventory-page coverage with no complaint poles and archive policy");
    const marker = i => map.items.find(x => x.poleCode === poleRows[i].pole_code);
    for (const [i, expected] of [[0,"none"],[1,"open"],[2,"inProgress"],[3,"high"],[4,"emergency"],[5,"open"],[6,"resolved"],[7,"emergency"],[8,"high"],[9,"high"]])
      check(marker(i).marker === expected, `marker precedence ${i}: ${expected}`);
    check(marker(7).totalComplaints === 2 && marker(7).openComplaints === 1 && marker(7).latestPriority === "Low" && marker(7).latestStatus === "Resolved", "latest distinct from unresolved urgency; lifetime totals");
    check(marker(9).latestPriority === "Medium" && marker(9).latestStatus === "In Progress", "deterministic latest ID tie break");
    check(marker(0).latestPriority === null && marker(0).openComplaints === 0, "no complaint popup nulls/counts");
    const q = new URLSearchParams({ zone: ward, category: "Exposed Wiring", priority: "Low" });
    check((await json("/admin/gis?" + q)).matchingCount === 0, "combined predicates must match the same complaint");
    q.set("priority", "High"); q.set("status", "Open");
    const selected = await json("/admin/gis?" + q);
    check(selected.matchingCount === 1 && selected.items[0].totalComplaints === 2, "matching complaint filters do not reduce lifetime counts");
    q.set("status", "In Progress");
    check((await json("/admin/gis?" + q)).matchingCount === 0, "same complaint status predicate");
    for (const filters of [{ward:ward+" tie"}, {street:"Other fixture street"}, {operationalStatus:"Inactive"}, {search:poleRows[13].pole_code}]) {
      check((await json(mapPath + "&" + new URLSearchParams(filters))).matchingCount === 1, "ward street operational and Pole ID filters");
    }
    check((await json(mapPath + "&search=%25")).matchingCount === 0, "literal wildcard search escaped");
    check((await json(mapPath + "&ward=" + encodeURIComponent("' OR true --"))).matchingCount === 0, "parameterized filters");
    const opts = await json("/admin/gis/options");
    check(opts.locations.some(x=>x.zone===ward && x.street==="Fixture street"), "real dependent geography options");
    const path = "/admin/analytics?period=custom&from=2026-06-05&to=2026-06-05";
    const analytics = await json(path);
    const { rows: [independent] } = await pool.query(`SELECT count(*)::int total,
      count(*) FILTER(WHERE status='Open')::int open,
      count(*) FILTER(WHERE status='In Progress')::int "inProgress",
      count(*) FILTER(WHERE status='Resolved')::int resolved,
      count(*) FILTER(WHERE priority='High')::int high,
      count(*) FILTER(WHERE priority='Emergency')::int emergency,
      count(*) FILTER(WHERE priority='Emergency' AND status<>'Resolved')::int "unresolvedEmergency"
      FROM complaints WHERE created_at >= '2026-06-05T00:00:00Z' AND created_at < '2026-06-06T00:00:00Z'`);
    for (const [key,value] of Object.entries(independent)) check(analytics.metrics[key] === value, `independent card aggregate ${key}`);
    const inventory = await pool.query("SELECT count(*)::int n FROM light_poles WHERE deleted_at IS NULL");
    check(analytics.metrics.totalPoles === inventory.rows[0].n, "independent inventory not date scoped");
    check(analytics.timezone === "UTC" && analytics.submissions.length === 1 && analytics.submissions[0].count === independent.total, "UTC time bucket totals");
    check(analytics.metrics.resolutionPercentage === independent.resolved / independent.total * 100, "current resolution percentage");
    check(analytics.wards.reduce((sum,w)=>sum+w.total,0) === independent.total, "no join multiplication");
    const ownWard = analytics.wards.find(w=>w.ward===ward);
    check(ownWard.totalPoles===14 && ownWard.total===14 && ownWard.emergency===4 && ownWard.high===3 && ownWard.pending===11, "ward independently expected totals including archived complaints");
    const tieWard = analytics.wards.find(w=>w.ward===ward+" tie");
    check(tieWard.total===1 && tieWard.resolved===1, "both midnight neighbors excluded");
    for (const [group,column] of [["priorities","priority"],["statuses","status"],["categories","category"]]) {
      const expected = (await pool.query(`SELECT ${column} name,count(*)::int count FROM complaints
        WHERE created_at >= '2026-06-05T00:00:00Z' AND created_at < '2026-06-06T00:00:00Z' GROUP BY ${column}`)).rows;
      check(analytics[group].reduce((sum,x)=>sum+x.count,0)===independent.total, `distribution sums ${group}`);
      for (const row of analytics[group]) check(row.count===(expected.find(x=>x.name===row.name)?.count??0), `independent ${group} ${row.name}`);
    }
    const independentWards = (await pool.query(`SELECT p.zone,p.ward,count(*)::int total,count(*) FILTER(WHERE c.status<>'Resolved')::int pending
      FROM complaints c JOIN light_poles p ON p.id=c.pole_id
      WHERE c.created_at >= '2026-06-05T00:00:00Z' AND c.created_at < '2026-06-06T00:00:00Z' GROUP BY p.zone,p.ward`)).rows;
    for (const row of analytics.wards) {
      check(row.total===(independentWards.find(x=>x.zone===row.zone && x.ward===row.ward)?.total??0), "all wards independent totals");
      check(row.pending===row.open+row.inProgress, "pending definition");
    }
    const peak = (rows,key) => { const n=Math.max(0,...rows.map(x=>x[key]));return n?rows.filter(x=>x[key]===n).map(x=>x.ward ? `${x.zone} · ${x.ward}` : x.name).sort():[]; };
    assert.deepEqual([...analytics.insights.highestVolumeWards].sort(),peak(independentWards,"total")); checks++;
    assert.deepEqual([...analytics.insights.mostUnresolvedWards].sort(),peak(independentWards,"pending")); checks++;
    assert.deepEqual([...analytics.insights.mostCommonCategories].sort(),peak(analytics.categories,"count")); checks++;
    const empty = await json("/admin/analytics?period=custom&from=1900-01-01&to=1900-01-03");
    check(empty.metrics.total===0 && empty.metrics.resolutionPercentage===0 && empty.insights.highestVolumeWards.length===0, "honest no data insights/zero denominator");
    check(empty.submissions.length===3 && empty.submissions.every(x=>x.count===0) && empty.priorities.length===4 && empty.categories.length===7, "zero categories and daily buckets");
    const monthly = await json("/admin/analytics?period=custom&from=1900-01-15&to=1900-03-03&bucket=monthly");
    check(monthly.submissions.length===3 && monthly.submissions[2].name==="1900-03-01", "monthly buckets include partial first/last months");
    for (const period of ["today","7d","30d","90d"]) {
      const r = await json("/admin/analytics?period="+period);
      check((Date.parse(r.to)-Date.parse(r.from))/86400000+1===(period==="today"?1:parseInt(period)), "preset inclusive days");
    }
    const custom = reportingWindow({period:"custom",from:"2026-06-05",to:"2026-06-05"});
    check(custom.start.toISOString()==="2026-06-05T00:00:00.000Z" && custom.end.toISOString()==="2026-06-06T00:00:00.000Z", "identical half-open drilldown boundaries");
    check(reportingWindow({period:"today"},new Date("2026-06-05T23:59:59Z")).from==="2026-06-05", "UTC today before midnight");
    check(reportingWindow({period:"today"},new Date("2026-06-06T00:00:00Z")).from==="2026-06-06", "UTC today after midnight");
    const drilled = await json("/admin/complaints?"+new URLSearchParams({from:analytics.from,to:analytics.to,priority:"Emergency"}));
    check(drilled.total===analytics.metrics.emergency, "complaint drilldown identical scope and inclusive boundaries");
    for (const invalid of ["period=custom&from=2026-02-30&to=2026-03-01","period=custom&from=2026-06-06&to=2026-06-05","period=custom&from=2026-01-01","period=7d&from=2026-01-01","period=no","bucket=no","period=custom&from=1900-01-01&to=2026-01-01"])
      check((await api("/admin/analytics?"+invalid)).status===400,"invalid date contract rejected");
    for (const invalid of ["priority=no","operationalStatus=no","status=no","search="+ "x".repeat(101),"unknown=1"])
      check((await api("/admin/gis?"+invalid)).status===400,"invalid map filter rejected");
    const privateKeys = /citizen|mobile|email|remarks|photo|attachment|storage|history|assignedTeam/i;
    const keys = value => value && typeof value==="object" ? Object.entries(value).flatMap(([k,v])=>[k,...keys(v)]) : [];
    check(!keys(map).some(k=>privateKeys.test(k)) && !keys(analytics).some(k=>privateKeys.test(k)), "minimal responses omit private data");
    // PostgreSQL temp tables simulate legacy corrupt/missing coordinates without disabling
    // real constraints, touching registered assets or changing the production schema.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`CREATE TEMP TABLE light_poles (id int,pole_code text,zone text,ward text,street text,address text,
        latitude double precision,longitude double precision,operational_status text,deleted_at timestamptz) ON COMMIT DROP`);
      await client.query(`CREATE TEMP TABLE complaints (id int,pole_id int,priority text,status text,created_at timestamptz) ON COMMIT DROP`);
      await client.query(`INSERT INTO light_poles VALUES
        (1,'missing','z','w','s','a',null,72,'Active',null),
        (2,'invalid','z','w','s','a',91,72,'Active',null),
        (3,'nan','z','w','s','a','NaN',72,'Active',null),
        (4,'valid','z','w','s','a',0,0,'Active',null)`);
      const safe = projectGisRows((await client.query(gisQuery({}))).rows);
      check(safe.matchingCount===4 && safe.omittedCount===3 && safe.items.length===1, "database missing invalid NaN coordinates safely omitted");
      await client.query("ROLLBACK");
    } finally { client.release(); }
    check(!validCoordinates(Infinity,72) && !validCoordinates(0,null) && validCoordinates(-90,180), "finite bounds and missing coordinate guards");
    const plan = (await pool.query({text:"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+gisQuery({zone:ward}).text,values:gisQuery({zone:ward}).values})).rows[0]["QUERY PLAN"][0];
    console.log(`Reviewed map PostgreSQL plan: ${plan.Plan["Node Type"]}; ${plan["Execution Time"]} ms; existing pole/complaint indexes retained.`);
    console.log(`PASS: ${checks} GIS/analytics API/database checks.`);
    if (process.argv.includes("--seed-browser")) {
      await writeFile(fixtureFile,JSON.stringify({poleIds,ward,poleCode:poleRows[7].pole_code,date:"2026-06-05"}),{mode:0o600});
      console.log(`Kept owned fixtures for browser checks: ward ${ward}, pole ${poleRows[7].pole_code}, date 2026-06-05.`);
    } else await cleanup(poleIds);
  }
} catch (error) {
  if (poleIds.length) await cleanup(poleIds);
  throw error;
} finally { await pool.end(); }
