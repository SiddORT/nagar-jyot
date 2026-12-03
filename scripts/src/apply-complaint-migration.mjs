import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../../lib/db/migrations/0000_pole_status_baseline.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../../lib/db/migrations/0001_citizen_complaints.sql", import.meta.url), "utf8"));
  console.log("Additive citizen complaint migration applied.");
} finally { await pool.end(); }
