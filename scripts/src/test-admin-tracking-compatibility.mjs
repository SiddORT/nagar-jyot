// Verify the real tracking projection against administrator state changes.
// Prefer merged working-tree sources; --revision main-repl/main permits a
// non-mutating compatibility probe while task branches are still isolated.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as database from "../../lib/db/src/index.ts";
import { registerComplaint } from "../../artifacts/api-server/src/lib/complaints.ts";
import { updateComplaint } from "../../artifacts/api-server/src/lib/admin-complaints.ts";
import { cleanupFixtureComplaints } from "./complaint-test-cleanup.mjs";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { transformSync } = require("esbuild");
const revisionArg = process.argv.indexOf("--revision");
const revision = revisionArg >= 0 ? process.argv[revisionArg + 1] : null;
async function source(path) {
  return revision ? execFileSync("git", ["show", `${revision}:${path}`], { encoding: "utf8" })
    : readFile(new URL("../../" + path, import.meta.url), "utf8");
}
// Transpile the actual source without rewriting it, injecting only its normal
// workspace dependencies. No tracking behavior is copied or mocked.
function load(code, dependencies) {
  const module = { exports: {} };
  const compiled = transformSync(code, { loader: "ts", format: "cjs", target: "node22" }).code;
  new Function("require", "exports", "module", compiled)(
    name => {
      if (!(name in dependencies)) throw new Error(`Unexpected source dependency: ${name}`);
      return dependencies[name];
    }, module.exports, module);
  return module.exports;
}
let poleId;
try {
  const schemas = load(await source("lib/api-zod/src/generated/api.ts"), { zod: require("zod") });
  const tracking = load(await source("artifacts/api-server/src/lib/complaint-tracking.ts"), {
    "drizzle-orm": require("drizzle-orm"), "@workspace/db": database, "@workspace/api-zod": schemas,
  });
  const { rows: admins } = await database.pool.query("SELECT id,name FROM administrators WHERE role='admin' ORDER BY id LIMIT 1");
  if (!admins.length) throw new Error("A configured administrator is required");
  const { rows: poles } = await database.pool.query(`INSERT INTO light_poles(zone,ward,street,address,latitude,longitude,installation_date,operational_status,is_demo)
    VALUES ('Tracking compatibility fixture','Test Ward',$1,'Fictional test address',19,73,'2026-01-01','Active',true) RETURNING id,pole_code`,
    [`Compatibility ${randomUUID()}`]);
  poleId = poles[0].id;
  const registered = await registerComplaint({ poleCode: poles[0].pole_code, category: "Other", priority: "Low",
    remarks: "Private citizen note", citizenName: "Test Citizen", mobile: "9876543210" }, randomUUID());
  const credentials = { reference: registered.reference, mobile: "9876543210" };
  let version = 1;
  let currentStatus = "Open";
  for (const status of ["Open", "In Progress", "Resolved", "Open"]) {
    if (status !== currentStatus) {
      const c = await updateComplaint(registered.reference, { version, status, remarks: "Private admin remarks" }, admins[0]);
      version = c.version;
      currentStatus = c.status;
    }
    const tracked = await tracking.readTrackedComplaint(credentials);
    assert.equal(tracked.status, status);
    assert.deepEqual(Object.keys(tracked).sort(), ["createdAt","poleCode","reference","status"]);
  }
  assert.equal(await tracking.readTrackedComplaint({ ...credentials, mobile: "1234567890" }), null);
  await database.pool.query("UPDATE light_poles SET deleted_at=now() WHERE id=$1", [poleId]);
  assert.equal((await tracking.readTrackedComplaint(credentials)).status, "Open");
  console.log(`PASS: ${revision ? `tracking projection from ${revision}` : "working-tree tracking projection"} reads the same complaint through Open, In Progress, Resolved and reopening; only four public fields, wrong mobile denied, archived association retained.`);
} finally {
  if (poleId) {
    const { rows } = await database.pool.query("SELECT id FROM complaints WHERE pole_id=$1", [poleId]);
    await cleanupFixtureComplaints(rows.map(x => x.id), [poleId]);
    await database.pool.query("DELETE FROM light_poles WHERE id=$1", [poleId]);
  }
  await database.pool.end();
}
