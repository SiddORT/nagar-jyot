// Owned PostgreSQL fixtures only. Cleanup runs on failure; never alters unrelated records.
// pnpm --filter @workspace/scripts exec tsx src/test-dashboard.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";
import { getDashboardOperations } from "../../artifacts/api-server/src/lib/dashboard.ts";
import { reportingWindow, projectGisRows } from "../../artifacts/api-server/src/lib/gis-analytics.ts";
import { cleanupFixtureComplaints } from "./complaint-test-cleanup.mjs";
const run = `Command ${randomUUID().slice(0, 8)}`;
const fixtureFile = "/tmp/dashboard-browser-fixture.json";
const ids = [];
let cookie = "";
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
const api = (path, options = {}) => fetch(`http://localhost:80/api${path}`, {
  ...options, headers: { ...(cookie ? { cookie } : {}), ...options.headers },
});
const json = async path => {
  const r = await api(path);
  assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`);
  check(r.headers.get("cache-control")?.includes("no-store"), "private reads never cached");
  return r.json();
};
try {
  if (process.argv.includes("--cleanup-browser")) {
    const fixture = JSON.parse(await readFile(fixtureFile, "utf8"));
    const { rows } = await pool.query("SELECT id FROM light_poles WHERE id=ANY($1::int[]) AND ward=$2 AND address='Owned test fixture'", [fixture.ids, fixture.run]);
    assert.equal(rows.length, fixture.ids.length, "owned fixture allowlist");
    ids.push(...rows.map(r => r.id));
    await unlink(fixtureFile);
  } else {
  for (const p of ["/admin/dashboard/operations", "/admin/dashboard/recent", "/admin/analytics", "/admin/gis"]) {
    const r = await api(p);
    check(r.status === 401 && r.headers.get("cache-control")?.includes("no-store"), "anonymous reads blocked");
  }
  const login = await api("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@lighttrack.demo", password: "Admin@123", rememberMe: false }) });
  assert.equal(login.status, 200, "existing demo administrator must be seeded");
  cookie = login.headers.getSetCookie().findLast(x => /^lighttrack_session=[a-f0-9]/.test(x)).split(";")[0];
  const adminId = (await login.json()).id;
  const poles = [];
  for (let i = 0; i < 14; i++) {
    const { rows: [p] } = await pool.query(`INSERT INTO light_poles
      (zone,ward,street,address,latitude,longitude,installation_date,operational_status,deleted_at,status_changed_at)
      VALUES($1,$2,$3,'Owned test fixture',19.1,72.9,'2026-01-01',$4,$5,$6) RETURNING id,pole_code`,
    [i === 1 ? `${run} B` : `${run} A`, run, run,
      i % 3 === 0 ? "Inactive" : i % 3 === 1 ? "Under Maintenance" : "Active",
      i === 13 ? new Date() : null, i === 0 ? new Date("2026-06-01T00:00:00Z") : null]);
    ids.push(p.id); poles.push(p);
  }
  const fixtures = [];
  const add = async (pole, priority, status, createdAt, category = "Dim Light") => {
    const { rows: [c] } = await pool.query(`INSERT INTO complaints
      (pole_id,category,priority,status,remarks,citizen_name,mobile,idempotency_key,payload_hash,created_at,resolved_at,resolved_by)
      VALUES($1,$2,$3,$4,'Owned fixture remarks','Private fixture citizen','9999999999',$5,$6,$7,$8,$9)
      RETURNING id,complaint_code`,
    [poles[pole].id, category, priority, status, randomUUID(), "a".repeat(64), createdAt,
      status === "Resolved" ? new Date(createdAt) : null, status === "Resolved" ? adminId : null]);
    fixtures.push(c); return c;
  };
  // Emergency + newer resolved must remain red; High precedes In Progress; neutral Open never green.
  await add(0, "Emergency", "Open", "2026-06-05T00:00:00Z");
  await add(0, "Low", "Resolved", "2026-06-05T22:00:00Z");
  await add(1, "High", "Open", "2026-06-05T23:59:59.999Z", "Exposed Wiring");
  await add(1, "Low", "In Progress", "2026-06-05T12:00:00Z");
  await add(2, "Low", "Open", "2026-06-05T01:00:00Z");
  await add(2, "Medium", "Resolved", "2026-06-05T02:00:00Z");
  await add(3, "Medium", "In Progress", "2026-06-05T03:00:00Z");
  await add(4, "Emergency", "Resolved", "2026-06-05T04:00:00Z");
  await add(13, "Emergency", "In Progress", "2026-06-05T05:00:00Z");
  await add(5, "High", "Open", "2026-06-04T23:59:59.999Z");
  await add(6, "Low", "Open", "2026-06-06T00:00:00Z");
  for (let i = 0; i < 12; i++) await add(7, "Low", "Open", "2026-06-05T10:00:00Z");
  // Multiple history rows and attachment metadata cannot multiply aggregates.
  for (let i = 0; i < 3; i++) await pool.query(`INSERT INTO complaint_history
    (complaint_id,type,actor_type,actor_name) VALUES($1,'priority','system','Fixture')`, [fixtures[0].id]);
  await pool.query(`INSERT INTO complaint_attachments(complaint_id,storage_key,content_type,byte_size,width,height)
    VALUES($1,$2,'image/png',1,1,1)`, [fixtures[0].id, `owned-dashboard-fixture/${randomUUID()}`]);
  if (process.argv.includes("--seed-browser")) {
    await writeFile(fixtureFile, JSON.stringify({ run, ids, poles, fixtures }));
    console.log(`Browser fixtures: ${fixtureFile}; ward ${run}; first pole ${poles[0].pole_code}`);
    ids.length = 0; // preserve only on explicit seed request
  } else {
  const a = await json("/admin/analytics?period=custom&from=2026-06-05&to=2026-06-05");
  const { rows: [totals] } = await pool.query(`SELECT count(*)::int total,
    count(*) FILTER(WHERE status='Open')::int open,
    count(*) FILTER(WHERE status='In Progress')::int "inProgress",
    count(*) FILTER(WHERE status='Resolved')::int resolved,
    count(*) FILTER(WHERE priority='Emergency')::int emergency,
    count(*) FILTER(WHERE priority='Emergency' AND status<>'Resolved')::int "unresolvedEmergency"
    FROM complaints WHERE created_at >= '2026-06-05T00:00:00Z' AND created_at < '2026-06-06T00:00:00Z'`);
  for (const [k, v] of Object.entries(totals)) check(a.metrics[k] === v, `independent KPI ${k}`);
  check(a.metrics.resolutionPercentage === totals.resolved / totals.total * 100, "resolution denominator");
  check(a.submissions[0].count === totals.total, "trend equals submission total");
  for (const [group, col] of [["statuses", "status"], ["priorities", "priority"], ["categories", "category"]]) {
    const { rows } = await pool.query(`SELECT ${col} name,count(*)::int count FROM complaints
      WHERE created_at >= '2026-06-05T00:00:00Z' AND created_at < '2026-06-06T00:00:00Z' GROUP BY ${col}`);
    for (const x of a[group]) check(x.count === (rows.find(r => r.name === x.name)?.count ?? 0), `${group} ${x.name}`);
  }
  const own = a.wards.filter(w => w.ward === run);
  check(own.length === 2 && own.reduce((n, w) => n + w.totalPoles, 0) === 13, "zone-unambiguous inventory independent of dates");
  check(own.reduce((n, w) => n + w.total, 0) === 21, "archived complaints retained without duplicate joins");
  for (const w of own) {
    const list = await json("/admin/complaints?" + new URLSearchParams({ ward: w.ward, zone: w.zone,
      from: a.from, to: a.to, pageSize: "50" }));
    check(list.total === w.total, "ward complaint drilldown agrees");
  }
  const map = await json("/admin/gis?ward=" + encodeURIComponent(run));
  check(map.items.length === 13 && map.matchingCount === 13, "map covers more than inventory page and excludes archive");
  for (const [i, marker] of [[0, "emergency"], [1, "high"], [2, "open"], [3, "inProgress"], [4, "resolved"], [8, "none"]])
    check(map.items.find(p => p.poleCode === poles[i].pole_code)?.marker === marker, `marker ${marker}`);
  check(map.items.find(p => p.poleCode === poles[0].pole_code).latestPriority === "Low", "latest is not most urgent");
  check((await json("/admin/gis?" + new URLSearchParams({ ward: run, priority: "High", status: "In Progress" }))).matchingCount === 0,
    "combined complaint predicates must match one complaint");
  check(projectGisRows([{ latitude: null, longitude: 72 }, { latitude: NaN, longitude: 0 },
    { latitude: 19, longitude: 181 }, { latitude: 0, longitude: 0 }]).omittedCount === 3, "missing and invalid coordinates excluded");
  const ops = await json("/admin/dashboard/operations");
  const inv = (await pool.query(`SELECT count(*)::int total,
    count(*) FILTER(WHERE operational_status='Active')::int active,
    count(*) FILTER(WHERE operational_status IN ('Inactive','Under Maintenance'))::int non
    FROM light_poles WHERE deleted_at IS NULL`)).rows[0];
  check(ops.totalPoles === inv.total && ops.operational === inv.active && ops.nonOperational === inv.non, "inventory independent counts");
  check((await json("/admin/poles?status=Non-Operational")).total === inv.non, "combined inventory drilldown");
  for (const group of ops.alerts) {
    const path = group.href.replace(/^\/admin\/light-poles/, "/admin/poles");
    const list = await json(path);
    check(list.total === group.total, `${group.type} exact full-list link`);
    check(group.items.length === Math.min(group.total, ops.previewLimit), "bounded preview disclosed");
  }
  const fixed = await getDashboardOperations(7, new Date("2026-06-12T00:00:00Z"));
  check(fixed.pendingBefore === "2026-06-05T00:00:00.000Z", "exact seven day cutoff");
  const pending = fixed.alerts.find(g => g.type === "Long-pending unresolved");
  check(!pending.items.some(r => r.identifier === fixtures[0].complaint_code), "age cutoff excludes exact boundary");
  check(!fixed.alerts.find(g => g.type === "Unresolved Emergency").items.some(r => r.identifier === fixtures[1].complaint_code),
    "resolved emergencies do not alert");
  const non = fixed.alerts.find(g => g.type === "Non-operational poles");
  // Test exact own pole timestamps directly even when global previews are full.
  const one = map.items.find(p => p.poleCode === poles[0].pole_code);
  check(one.operationalStatus === "Inactive", "nonoperational stored status retained");
  check(non.items.every(r => r.reportedAt === null || Number.isFinite(Date.parse(r.reportedAt))), "no invented report times");
  const recent = await json("/admin/dashboard/recent?search=" + encodeURIComponent(run));
  const expected = (await pool.query(`SELECT c.complaint_code FROM complaints c JOIN light_poles p ON p.id=c.pole_id
    WHERE p.ward=$1 ORDER BY c.created_at DESC,c.id DESC LIMIT 10`, [run])).rows;
  assert.deepEqual(recent.map(r => r.reference), expected.map(r => r.complaint_code)); checks++;
  const keys = ["reference","poleCode","zone","ward","street","category","priority","status","createdAt"].sort();
  for (const row of recent) { assert.deepEqual(Object.keys(row).sort(), keys); checks++; }
  check((await json("/admin/dashboard/recent?search=" + fixtures[0].complaint_code))[0]?.reference === fixtures[0].complaint_code,
    "search reaches old rows beyond initial ten");
  const serialized = JSON.stringify({ recent, ops, map, a });
  check(!serialized.includes("Private fixture citizen") && !serialized.includes("9999999999") &&
    !serialized.includes("Owned fixture remarks") && !serialized.includes("storageKey"), "dashboard payload omits private fields");
  for (const path of ["/admin/dashboard/operations?longPendingDays=0", "/admin/dashboard/operations?longPendingDays=366",
    "/admin/dashboard/recent?unknown=x", "/admin/complaints?pendingBefore=invalid",
    "/admin/analytics?period=custom&from=2026-02-30&to=2026-03-01"]) {
    check((await api(path)).status === 400, "invalid inputs rejected");
  }
  for (const [period, days] of [["7d",7],["30d",30],["90d",90]]) {
    const w = reportingWindow({ period }, new Date("2026-06-05T23:59:59Z"));
    check((w.end - w.start) / 86400000 === days, "inclusive preset duration");
  }
  console.log(`Dashboard: ${checks} checks passed; owned fixtures cleaned up.`);
  }
  }
} finally {
  if (cookie) await api("/auth/logout", { method: "POST" });
  if (ids.length) {
    const { rows } = await pool.query("SELECT id FROM complaints WHERE pole_id=ANY($1::int[])", [ids]);
    await cleanupFixtureComplaints(rows.map(r => r.id), ids);
    await pool.query("DELETE FROM light_poles WHERE id=ANY($1::int[])", [ids]);
  }
  await pool.end();
}
