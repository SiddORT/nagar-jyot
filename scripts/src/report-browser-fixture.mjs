// Creates/removes ONLY owned browser-test data. No citizen uploads or unrelated records.
import { randomUUID } from "node:crypto";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";
import { cleanupFixtureComplaints } from "./complaint-test-cleanup.mjs";
const file = "/tmp/reports-browser-fixture.json";
try {
  if(process.argv.includes("--cleanup")) {
    const fixture=JSON.parse(await readFile(file,"utf8"));
    const {rows}=await pool.query("SELECT id FROM complaints WHERE pole_id=$1",[fixture.poleId]);
    await cleanupFixtureComplaints(rows.map(r=>r.id),[fixture.poleId]);
    await pool.query("DELETE FROM light_poles WHERE id=$1 AND zone=$2",[fixture.poleId,fixture.zone]);
    await unlink(file);
    console.log("Removed owned browser report fixture.");
  } else {
    const zone=`Browser reports ${randomUUID().slice(0,8)}`;
    const {rows:[p]}=await pool.query(`INSERT INTO light_poles(zone,ward,street,address,latitude,longitude,installation_date,operational_status,is_demo)
      VALUES($1,'Report test ward','Report test street','Fictional report address',19,73,'2026-01-01','Active',true) RETURNING id,pole_code`,[zone]);
    await writeFile(file,JSON.stringify({poleId:p.id,poleCode:p.pole_code,zone}),{mode:0o600});
    await pool.query(`INSERT INTO complaints(pole_id,category,priority,remarks,citizen_name,mobile,idempotency_key,payload_hash,created_at)
      SELECT $1,'Other',CASE WHEN i=1 THEN 'Emergency' ELSE 'Low' END,'Owned browser fixture','Fictional Report Citizen','9876543210',gen_random_uuid(),repeat('a',64),now() FROM generate_series(1,31) i`,[p.id]);
    console.log(`Seeded ${zone}, ${p.pole_code}, 31 Open complaints. Fixture IDs stored at ${file}.`);
  }
} finally {await pool.end();}
