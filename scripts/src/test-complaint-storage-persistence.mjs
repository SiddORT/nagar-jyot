// Run `... tsx ... seed`, restart the API, then run `... tsx ... verify`.
// The temporary probe state is test output, not a deliverable or browser data.
import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { photoStore } from "../../artifacts/api-server/src/lib/complaint-storage.ts";
import { pool } from "../../lib/db/src/index.ts";
const stateFile="/tmp/lighttrack-complaint-storage-probe.json";
const bytes="LightTrack durable private storage persistence probe";
try {
  if(process.argv[2]==="seed") {
    const key=photoStore.newKey();
    await pool.query("INSERT INTO complaint_photo_staging(storage_key) VALUES ($1)",[key]);
    await photoStore.save(key,Buffer.from(bytes),"text/plain");
    await writeFile(stateFile,JSON.stringify({key}),{mode:0o600});
    console.log("PASS: durable probe saved and database ledger committed; ready for API restart.");
  } else if(process.argv[2]==="verify") {
    const {key}=JSON.parse(await readFile(stateFile,"utf8"));
    try {
      const ledger=await pool.query("SELECT storage_key FROM complaint_photo_staging WHERE storage_key=$1",[key]);
      assert.equal(ledger.rowCount,1);
      const parts=key.slice(1).split("/");
      const signed=await fetch("http://127.0.0.1:1106/object-storage/signed-object-url",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({bucket_name:parts[0],object_name:parts.slice(1).join("/"),method:"GET",expires_at:new Date(Date.now()+60000).toISOString()}),
      });
      assert.ok(signed.ok);
      const {signed_url}=await signed.json();
      const stored=await fetch(signed_url);
      assert.ok(stored.ok);
      assert.equal(await stored.text(),bytes);
      const anonymous=await fetch(`https://storage.googleapis.com${key}`);
      assert.ok([401,403,404].includes(anonymous.status),"object must not be anonymously readable");
      console.log("PASS: object bytes and database ledger survived API restart; anonymous read denied.");
    } finally {
      await photoStore.remove(key);
      await pool.query("DELETE FROM complaint_photo_staging WHERE storage_key=$1",[key]);
      await unlink(stateFile);
    }
  } else throw new Error("Specify seed or verify");
} finally { await pool.end(); }
