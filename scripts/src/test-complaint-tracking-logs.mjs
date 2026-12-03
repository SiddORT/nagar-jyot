import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// Capture the actual structured request/error logs, not only source patterns.
const run = spawnSync("pnpm", ["--filter", "@workspace/scripts", "exec", "tsx", "src/test-complaint-tracking.mjs"], {
  encoding: "utf8",
  env: { ...process.env, NODE_ENV: "production", LOG_LEVEL: "info" },
  maxBuffer: 4 * 1024 * 1024,
});
const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
assert.equal(run.status, 0, output);
for (const credential of ["PRIVATE-RAW-SECRET", "private SQL", "98765", "private@example.invalid", "reference=private", "mobile=private"]) {
  assert.ok(!output.includes(credential), `Tracking logs leaked fixture credential: ${credential}`);
}
assert.ok(output.includes('"url":"/api/complaints/lookup"'), "Expected actual tracking request logs");
assert.ok(output.includes("Complaint lookup temporarily unavailable."), "Expected simulated database-error log");
console.log(output.split("\n").find(line => line.startsWith("PASS:")));
console.log("PASS: actual production-format request/error logs contain no lookup credentials, query values, malformed body or SQL exception.");
