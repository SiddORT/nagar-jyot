import { readFile } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";

// Explicit development/staging migration entry point, never called at startup.
// Production execution is a separate operator-reviewed action.
try {
  if (process.env.NODE_ENV === "production") throw new Error("Review and apply the migration SQL explicitly in production.");
  await pool.query(await readFile(new URL("../../lib/db/migrations/0002_admin_complaint_management.sql", import.meta.url), "utf8"));
  console.log("Additive admin complaint migration applied.");
} finally { await pool.end(); }
