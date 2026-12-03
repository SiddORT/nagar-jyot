import { pool } from "../../lib/db/src/index.ts";

/**
 * Owner-only development test teardown. The exclusive table lock prevents any
 * request from writing history while the trigger is disabled. Delete only the
 * explicitly supplied fixture complaint IDs, never real complaint records.
 * Audit immutability remains enforced in all application requests.
 */
export async function cleanupFixtureComplaints(ids, fixturePoleIds) {
  if (!ids.length) return;
  if (!fixturePoleIds.length) throw new Error("Fixture pole allowlist required");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id FROM complaints WHERE id = ANY($1::int[]) AND pole_id = ANY($2::int[])", [ids, fixturePoleIds]);
    if (rows.length !== ids.length) throw new Error("Refusing to remove non-fixture complaint");
    await client.query("LOCK TABLE complaint_history IN ACCESS EXCLUSIVE MODE");
    await client.query("ALTER TABLE complaint_history DISABLE TRIGGER complaint_history_append_only");
    await client.query("DELETE FROM complaint_history WHERE complaint_id = ANY($1::int[])", [ids]);
    await client.query("ALTER TABLE complaint_history ENABLE TRIGGER complaint_history_append_only");
    await client.query("DELETE FROM complaint_attachments WHERE complaint_id = ANY($1::int[])", [ids]);
    await client.query("DELETE FROM complaints WHERE id = ANY($1::int[])", [ids]);
    await client.query("COMMIT");
  } catch (err) { await client.query("ROLLBACK"); throw err; }
  finally { client.release(); }
}
