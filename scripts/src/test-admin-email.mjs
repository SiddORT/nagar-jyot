// PostgreSQL temp fixtures never edit real accounts. --apply-current also applies
// the requested in-place migration and checks all existing account relationships.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pool, db } from "../../lib/db/src/index.ts";
import * as schema from "../../lib/db/src/schema/index.ts";
import { seedAdministrator } from "../../artifacts/api-server/src/lib/auth.ts";

const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { drizzle } = require("drizzle-orm/node-postgres");
const bcrypt = require("bcrypt");
const legacyEmail = "admin@lighttrack.demo";
const email = "admin@nagarjyot.demo";
const password = "Admin@123";
async function checkFixtures() {
const client = await pool.connect();
try {
  await drizzle(client, { schema }).transaction(async (isolated) => {
  await client.query(`CREATE TEMP TABLE administrators
    (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
     role text NOT NULL DEFAULT 'admin', password_hash text NOT NULL) ON COMMIT DROP`);
  for (const [table, column] of [["admin_sessions", "admin_id"], ["complaints", "resolved_by"], ["complaint_history", "actor_id"]]) {
    await client.query(`CREATE TEMP TABLE ${table}
      (id serial PRIMARY KEY, ${column} integer REFERENCES administrators(id)) ON COMMIT DROP`);
  }
  const accounts = async () => (await client.query("SELECT * FROM administrators ORDER BY id")).rows;
  await seedAdministrator(isolated);
  const [fresh] = await accounts();
  assert.equal(fresh.email, email);
  assert.equal(await bcrypt.compare(password, fresh.password_hash), true);
  await seedAdministrator(isolated);
  await seedAdministrator(isolated);
  assert.deepEqual(await accounts(), [fresh]);
  console.log("PASS fresh installation and repeated initialization keep one unchanged administrator.");

  // A non-default hash proves migration never resets an existing password.
  const customHash = await bcrypt.hash("Existing-custom-password", 4);
  await client.query("UPDATE administrators SET email=$1, password_hash=$2, name='Original administrator' WHERE id=$3",
    [legacyEmail, customHash, fresh.id]);
  for (const [table, column] of [["admin_sessions", "admin_id"], ["complaints", "resolved_by"], ["complaint_history", "actor_id"]]) {
    await client.query(`INSERT INTO ${table} (${column}) VALUES ($1)`, [fresh.id]);
  }
  const [before] = await accounts();
  await seedAdministrator(isolated);
  await seedAdministrator(isolated);
  assert.deepEqual(await accounts(), [{ ...before, email }]);
  for (const [table, column] of [["admin_sessions", "admin_id"], ["complaints", "resolved_by"], ["complaint_history", "actor_id"]]) {
    assert.equal((await client.query(`SELECT ${column} AS actor FROM ${table}`)).rows[0].actor, fresh.id);
  }
  console.log("PASS legacy migration preserves ID, custom password hash, name, role, sessions and complaint references.");

  await client.query("INSERT INTO administrators(email,name,role,password_hash) VALUES($1,'Conflict account','admin',$2)",
    [legacyEmail, customHash]);
  const conflict = await accounts();
  await assert.rejects(() => seedAdministrator(isolated), /both legacy and target accounts exist/);
  assert.deepEqual(await accounts(), conflict);
  console.log("PASS target-email conflict fails explicitly without changing either account.");
  });
} finally {
  client.release();
}
}

try {
  await checkFixtures();
  if (process.argv.includes("--apply-current")) {
    const snapshot = async () => ({
      accounts: (await pool.query("SELECT * FROM administrators ORDER BY id")).rows,
      sessions: (await pool.query("SELECT * FROM admin_sessions ORDER BY token_hash")).rows,
      complaints: (await pool.query("SELECT * FROM complaints ORDER BY id")).rows,
      history: (await pool.query("SELECT * FROM complaint_history ORDER BY id")).rows,
    });
    const before = await snapshot();
    assert.ok(before.accounts.some(a => a.email === legacyEmail || a.email === email), "current demo account exists");
    await seedAdministrator(db);
    await seedAdministrator(db);
    const after = await snapshot();
    assert.deepEqual(after, {
      ...before, accounts: before.accounts.map(a => a.email === legacyEmail ? { ...a, email } : a),
    });
    assert.equal(after.accounts.filter(a => a.email === email).length, 1);
    assert.equal(after.accounts.some(a => a.email === legacyEmail), false);
    console.log("PASS current database migrated in place; password hashes, IDs, sessions, complaints and history unchanged.");
  }
  if (process.argv.includes("--http")) {
    const base = "http://localhost:80/api/auth";
    const login = (address, pass = password) => fetch(`${base}/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: address, password: pass, rememberMe: false }),
    });
    assert.equal((await login(legacyEmail)).status, 401);
    assert.equal((await login(email, "incorrect-password")).status, 401);
    const response = await login(email);
    assert.equal(response.status, 200);
    const admin = await response.json();
    const stored = (await pool.query("SELECT id FROM administrators WHERE email=$1", [email])).rows[0];
    assert.equal(admin.id, stored.id);
    assert.equal(admin.email, email);
    assert.equal("passwordHash" in admin, false);
    const cookie = response.headers.getSetCookie().findLast(s => /^lighttrack_session=[a-f0-9]/.test(s)).split(";")[0];
    try {
      const me = await fetch(`${base}/me`, { headers: { cookie } });
      assert.equal(me.status, 200);
      assert.deepEqual(await me.json(), admin);
    } finally {
      assert.equal((await fetch(`${base}/logout`, { method: "POST", headers: { cookie } })).status, 200);
    }
    console.log("PASS new-email login with unchanged password, old-email rejection, wrong-password rejection and session identity.");
  }
} finally {
  await pool.end();
}
