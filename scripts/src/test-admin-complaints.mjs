// pnpm --filter @workspace/scripts exec tsx src/test-admin-complaints.mjs
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";
import { registerComplaint } from "../../artifacts/api-server/src/lib/complaints.ts";
import { updateComplaint } from "../../artifacts/api-server/src/lib/admin-complaints.ts";
import { photoStore } from "../../artifacts/api-server/src/lib/complaint-storage.ts";
import { cleanupFixtureComplaints } from "./complaint-test-cleanup.mjs";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const sharp = require("sharp");
const base = "http://localhost:80/api";
const fixtureFile = "/tmp/admin-complaint-browser-fixture.json";
const run = randomUUID().slice(0, 8);
let cookie = "";
let assertions = 0;
const check = (value, message) => { assert.ok(value, message); assertions++; };
async function api(path, method = "GET", data, headers = {}) {
  return fetch(base + path, { method, headers: { ...(cookie ? { cookie } : {}),
    ...(data ? { "Content-Type": "application/json" } : {}), ...headers },
    ...(data ? { body: JSON.stringify(data) } : {}) });
}
async function body(path) {
  const r = await api(path); assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`);
  return r.json();
}
async function cleanup(poleIds) {
  const rows = await pool.query("SELECT id FROM complaints WHERE pole_id = ANY($1::int[])", [poleIds]);
  const ids = rows.rows.map(x => x.id);
  const attachments = await pool.query("SELECT storage_key FROM complaint_attachments WHERE complaint_id = ANY($1::int[])", [ids]);
  for (const row of attachments.rows) await photoStore.remove(row.storage_key);
  await cleanupFixtureComplaints(ids, poleIds);
  await pool.query("DELETE FROM light_poles WHERE id = ANY($1::int[])", [poleIds]);
}
const poles = [];
try {
  if (process.argv.includes("--cleanup-browser")) {
    const saved = JSON.parse(await readFile(fixtureFile, "utf8"));
    await cleanup([saved.poleId]); await unlink(fixtureFile);
    console.log("Browser fixture removed."); process.exitCode = 0;
  } else {
    const poleResult = await pool.query(`INSERT INTO light_poles(zone,ward,street,address,latitude,longitude,installation_date,operational_status,is_demo)
      VALUES ($1,'Admin Test Ward',$2,'Fictional admin test address',18.9322,72.8264,'2026-01-01','Active',true) RETURNING *`,
      [`Admin test ${run}`, `Admin fixture ${run}`]);
    const pole = poleResult.rows[0]; poles.push(pole.id);
    const values = { poleCode: pole.pole_code, category: "Light Not Working", priority: "Medium",
      remarks: `Admin fixture ${run}`, citizenName: "Test Citizen", mobile: "9876543210", email: "citizen@example.test" };
    const key = randomUUID();
    const bytes = await sharp({ create: { width: 32, height: 24, channels: 3, background: "#E99A45" } }).jpeg().toBuffer();
    const form = new FormData();
    Object.entries(values).forEach(([k,v]) => form.set(k,v));
    form.set("photo", new Blob([bytes], { type: "image/jpeg" }), "test.jpg");
    const submitted = await fetch(base + "/complaints", { method: "POST",
      headers: { "X-LightTrack-Request": "complaint", "Idempotency-Key": key }, body: form });
    assert.equal(submitted.status, 200, await submitted.clone().text());
    const receipt = await submitted.json();
    const reference = receipt.reference;
    const path = `/admin/complaints/${reference}`;
    if (process.argv.includes("--seed-browser")) {
      await writeFile(fixtureFile, JSON.stringify({ poleId: pole.id, reference, poleCode: pole.pole_code }), { mode: 0o600 });
      console.log(`Browser fixture: ${reference}; pole ${pole.pole_code}. Kept for UI verification.`);
    } else {
      for (const p of ["/admin/complaints", "/admin/complaints/summary", "/admin/complaints/options", path, path + "/history", path + "/attachments/1"]) {
        const r = await api(p); check(r.status === 401, `anonymous denied ${p}`);
        check(r.headers.get("cache-control")?.includes("no-store"), "private auth failure noncacheable");
      }
      const login = await api("/auth/login", "POST", { email: "admin@lighttrack.demo", password: "Admin@123", rememberMe: false });
      check(login.status === 200, "existing administrator sign-in");
      cookie = login.headers.getSetCookie().findLast(s => /^lighttrack_session=[a-f0-9]/.test(s)).split(";")[0];
      const actor = await body("/auth/me");
      const detail = () => body(path);
      const history = () => body(path + "/history");
      let c = await detail();
      check(c.mobile === values.mobile && c.email === values.email && c.pole.address === pole.address, "private joined detail");
      check(c.pole.latitude === pole.latitude && !c.pole.archived, "official coordinates");
      const photo = c.attachments[0];
      const image = await api(path + `/attachments/${photo.id}`);
      check(image.status === 200 && image.headers.get("content-type").startsWith("image/jpeg"), "private linked image bytes");
      check(image.headers.get("cache-control").includes("no-store"), "private image never cached");
      check(Buffer.from(await image.arrayBuffer()).length > 0, "private photo nonempty");
      check(!JSON.stringify(c).includes("storageKey") && !JSON.stringify(c).includes("signed_url"), "no storage credentials in detail");
      check((await history()).length === 1 && (await history())[0].type === "submission", "one persisted submission event");
      const options = await body("/admin/complaints/options");
      check(options.teams.length === 3 && options.zones.includes(pole.zone), "configured teams and real options");
      const q = new URLSearchParams({ search: reference, zone: pole.zone, ward: pole.ward, category: values.category,
        priority: "Medium", status: "Open", from: receipt.createdAt.slice(0,10), to: receipt.createdAt.slice(0,10) });
      check((await body("/admin/complaints?" + q)).total === 1, "all filters combine including inclusive UTC dates");
      q.set("priority", "Low"); check((await body("/admin/complaints?" + q)).total === 0, "combined mismatch excludes");
      for (const term of [reference, pole.pole_code, pole.street]) {
        check((await body("/admin/complaints?" + new URLSearchParams({ search: term, zone: pole.zone }))).total === 1, "search complaint pole and street");
      }
      for (const bad of ["page=0", "page=100001", "pageSize=51", "sort=sql", "from=2026-02-30", "from=2026-12-01&to=2026-01-01", "status=Invalid"]) {
        check((await api("/admin/complaints?" + bad)).status === 400, "invalid bounded input rejected");
      }
      check((await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&page=99`)).items.length === 0, "out of range page empty");
      async function change(data, status = 200) {
        const before = await detail(); const r = await api(path, "PATCH", { version: before.version, ...data });
        assert.equal(r.status, status, await r.clone().text()); assertions++;
        if (status === 200) return r.json();
        const after = await detail(); check(after.version === before.version && after.status === before.status, "rejected edit unchanged");
      }
      await change({ status: "Open" }, 400);
      await change({ status: "Resolved", remarks: " " }, 400);
      await change({ status: "In Progress", actorId: 999 }, 400);
      await change({ assignedTeam: "Unconfigured Team" }, 400);
      await change({ priority: "Medium" }, 400);
      check((await api(path, "PATCH", { version: c.version, priority: "High" }, { origin: "https://foreign.example" })).status === 403, "cross-origin edit denied");
      c = await change({ status: "In Progress", assignedTeam: options.teams[0], priority: "High", remarks: "Dispatch inspection" });
      check(c.version === 2 && c.assignedTeam === options.teams[0], "three changes one atomic version");
      let h = await history();
      check(h.length === 4 && h.slice(1).every(e => e.actorId === actor.id && e.actorName === actor.name && e.remarks === "Dispatch inspection"), "all changes audit authenticated actor");
      const oldVersion = c.version;
      c = await change({ status: "Open", remarks: "Needs reassessment" });
      await change({ status: "In Progress" });
      c = await change({ status: "Resolved", remarks: "Replaced faulty driver" });
      check(c.resolvedAt && c.resolvedBy === actor.id, "resolution time/actor recorded");
      await change({ status: "In Progress" }, 400);
      await change({ status: "Open" }, 400);
      await change({ status: "Resolved", remarks: "Duplicate" }, 400);
      check((await api(path, "PATCH", { version: oldVersion, priority: "Low" })).status === 409, "stale edit conflict");
      const afterResolved = await history();
      c = await change({ status: "Open", remarks: "Fault recurred" });
      check(c.resolvedAt === null && c.resolvedBy === null, "reopening clears current resolution only");
      check((await history()).some(e => e.newValue === "Resolved" && e.remarks === "Replaced faulty driver"), "earlier resolution retained");
      check((await history()).length === afterResolved.length + 1, "reopening appended");
      c = await change({ status: "Resolved", remarks: "Direct open resolution" }); // Open -> Resolved
      c = await change({ status: "Open", remarks: "Testing recurrence" }); // Resolved -> Open
      c = await change({ assignedTeam: null, priority: "Emergency", remarks: "Escalated" });
      const summary = await body("/admin/complaints/summary");
      check(summary.total === summary.open + summary.inProgress + summary.resolved && summary.emergency > 0, "live citywide counters");
      check(summary.recent.some(x => x.reference === reference && x.priority === "Emergency"), "dashboard recent refreshed");
      const races = await Promise.all(["Low","High"].map(priority => api(path, "PATCH", { version: c.version, priority })));
      check(races.filter(r => r.status === 200).length === 1 && races.filter(r => r.status === 409).length === 1, "concurrent edit exactly one winner");
      c = await detail();
      const versionBefore = c.version, countBefore = (await history()).length;
      await assert.rejects(() => updateComplaint(reference, { version: c.version, priority: c.priority === "Low" ? "High" : "Low" },
        { id: -1, name: "Invalid actor FK test" }));
      c = await detail();
      check(c.version === versionBefore && (await history()).length === countBefore, "audit insertion failure rolls back state and history");
      const persisted = await pool.query("SELECT id FROM complaints WHERE complaint_code=$1", [reference]);
      await assert.rejects(() => pool.query("UPDATE complaint_history SET remarks='tamper' WHERE complaint_id=$1", [persisted.rows[0].id]));
      await assert.rejects(() => pool.query("DELETE FROM complaint_history WHERE complaint_id=$1", [persisted.rows[0].id]));
      check(true, "audit history rejects update and deletion");
      // Same HTTP payload, including original photo bytes, must recover original receipt.
      const retry = await fetch(base + "/complaints", { method: "POST", headers: { "X-LightTrack-Request": "complaint", "Idempotency-Key": key }, body: form });
      check(retry.status === 200 && JSON.stringify(await retry.json()) === JSON.stringify(receipt), "idempotent registration receipt unchanged after admin edits");
      for (const priority of ["Low","Medium","High","Emergency"]) {
        await registerComplaint({ ...values, priority }, randomUUID());
      }
      for (const [sort, expected] of [["priority_asc",["Low","Medium","High","Emergency"]], ["priority_desc",["Emergency","High","Medium","Low"]]]) {
        const list = await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&sort=${sort}`);
        const ranks = list.items.map(x => expected.indexOf(x.priority));
        check(ranks.every((x,i) => i===0 || ranks[i-1] <= x), "semantic priority sorting");
      }
      const newest = await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&sort=newest`);
      const oldest = await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&sort=oldest`);
      check(newest.items.map(x=>x.reference).join() === oldest.items.map(x=>x.reference).reverse().join(), "date ordering deterministic");
      const page1 = await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&pageSize=2`);
      const page2 = await body(`/admin/complaints?zone=${encodeURIComponent(pole.zone)}&pageSize=2&page=2`);
      check(page1.items.length === 2 && page2.items.length === 2 && !page2.items.some(x=>page1.items.some(y=>y.reference === x.reference)), "stable bounded disjoint pages");
      const other = newest.items.find(x=>x.reference !== reference);
      check((await api(`/admin/complaints/${other.reference}/attachments/${photo.id}`)).status === 404, "photo cannot cross complaint association");
      await pool.query("UPDATE light_poles SET deleted_at=now(),operational_status='Inactive' WHERE id=$1", [pole.id]);
      c = await detail(); check(c.pole.archived && c.pole.operationalStatus === "Inactive", "archived pole association retained");
      await change({ status: "In Progress", remarks: "Archived pole inspection" });
      const poleAfter = await pool.query("SELECT operational_status,qr_url FROM light_poles WHERE id=$1", [pole.id]);
      check(poleAfter.rows[0].operational_status === "Inactive" && poleAfter.rows[0].qr_url === pole.qr_url, "complaint never changes pole operational state or QR");
      const publicR = await fetch(base + `/poles/${pole.pole_code}`);
      check(publicR.status === 410, "public archived pole regression");
      const token = randomUUID().replaceAll("-","").repeat(2);
      const digest = createHash("sha256").update(token).digest("hex");
      await pool.query("INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,now()-interval '1 minute')", [digest,actor.id]);
      const expired = await api(path, "GET", undefined, { cookie: `lighttrack_session=${token}` });
      check(expired.status === 401, "expired session denied");
      await pool.query("DELETE FROM admin_sessions WHERE token_hash=$1", [digest]);
      console.log(`PASS: ${assertions} admin complaint assertions; registration/photo, filters, sorting, every transition, reasons, audit, conflicts, atomicity, dashboard, privacy and expired sessions.`);
    }
  }
} finally {
  if (cookie) await api("/auth/logout", "POST");
  if (poles.length && !process.argv.includes("--seed-browser")) await cleanup(poles);
  await pool.end();
}
