// Fixture-only integration checks against the real app, database and middleware.
// Run: pnpm --filter @workspace/scripts exec tsx src/test-complaint-tracking.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { db, pool, complaints, complaintAttachments, lightPoles } from "../../lib/db/src/index.ts";
import { registerComplaint } from "../../artifacts/api-server/src/lib/complaints.ts";
import { parseComplaint } from "../../artifacts/api-server/src/lib/complaint-validation.ts";
import { readTrackedComplaint } from "../../artifacts/api-server/src/lib/complaint-tracking.ts";
import { LookupComplaintResponse } from "../../lib/api-zod/src/index.ts";
import app from "../../artifacts/api-server/src/app.ts";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { eq, sql } = require("drizzle-orm");
const marker = randomUUID();
const server = app.listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}/api`;
let checks = 0;
let pole;
const check = (value, message) => { assert.ok(value, message); checks++; };
async function lookup(body, options = {}) {
  const r = await fetch(`${base}/complaints/lookup${options.suffix ?? ""}`, {
    method: options.method ?? "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": options.ip ?? "192.0.2.1", ...options.headers },
    ...(!["GET", "HEAD"].includes(options.method) ? {body: options.raw ?? JSON.stringify(body)} : {}),
  });
  check(r.headers.get("cache-control") === "no-store, private", `${r.status} is noncacheable`);
  return r;
}
try {
  [pole] = await db.insert(lightPoles).values({
    zone: `Tracking test ${marker}`, ward: "Fictional Ward", street: "Fictional Street",
    address: "Fixture only", latitude: 19, longitude: 73, installationDate: "2026-01-01",
    operationalStatus: "Active", isDemo: true,
  }).returning();
  const input = parseComplaint({
    poleCode: pole.poleCode, category: "Light Not Working", priority: "Medium",
    citizenName: `Private citizen ${marker}`, mobile: "+91 (98765) 43210",
    email: "private@example.invalid", remarks: `Private remarks ${marker}`,
    citizenLatitude: "18", citizenLongitude: "72",
  });
  const confirmation = await registerComplaint(input, randomUUID());
  const [row] = await db.select().from(complaints).where(eq(complaints.complaintCode, confirmation.reference));
  await db.insert(complaintAttachments).values({
    complaintId: row.id, storageKey: `/private-test/${marker}`, contentType: "image/jpeg",
    byteSize: 100, width: 10, height: 10,
  });
  const credentials = {reference: confirmation.reference, mobile: "+91 (98765) 43210"};
  let r = await lookup(credentials);
  check(r.status === 200, "matching normalized credentials succeed");
  let data = await r.json();
  check(Object.keys(data).sort().join(",") === "createdAt,poleCode,reference,status", "exact public allowlist");
  check(data.status === "Open" && data.reference === confirmation.reference && data.poleCode === pole.poleCode, "current state and identifiers");
  const publicJson = JSON.stringify(data);
  for (const secret of [input.mobile, input.citizenName, input.email, input.remarks, marker, "storageKey", "attachments", "assignedTeam", "audit"]) {
    check(!publicJson.includes(secret), "private data absent");
  }
  check((await lookup({...credentials, reference: ` ${credentials.reference} `, mobile: "+91.98765-43210"})).status === 200, "formatting normalization");
  const wrong = await lookup({...credentials, mobile: "+919999999999"});
  const unknown = await lookup({...credentials, reference: "CMP-1900-00000"});
  check(wrong.status === 404 && unknown.status === 404, "both non-matches return 404");
  check((await wrong.text()) === (await unknown.text()), "unknown and wrong phone responses identical");
  check((await lookup({...credentials, mobile: "9876543210"})).status === 404, "no country-code inference");
  for (const bad of [{reference: credentials.reference}, {mobile: credentials.mobile}, {}, null, [],
    {...credentials, reference: "x"}, {...credentials, reference: "x".repeat(41)},
    {...credentials, mobile: "1"}, {...credentials, mobile: " ".repeat(41)},
    {...credentials, mobile: ["9876543210"]}, {...credentials, email: "extra"},
    {...credentials, reference: "CMP-2026-00001' OR 1=1--"}]) {
    check((await lookup(bad, {ip: "192.0.2.2"})).status === 400, "invalid inputs rejected");
  }
  check((await lookup(credentials, {raw: '{"mobile":"PRIVATE-RAW-SECRET",', ip:"192.0.2.2"})).status === 400, "malformed JSON handled safely");
  r = await lookup(credentials, {raw: JSON.stringify({...credentials, mobile:"x".repeat(2000)}), ip:"192.0.2.2"});
  check(r.status === 413 && !(await r.text()).includes("xxxx"), "oversized payload bounded and not echoed");
  check((await lookup(credentials, {headers:{"Content-Type":"text/plain"},ip:"192.0.2.2"})).status === 415, "JSON only");
  check((await lookup(credentials, {suffix:"?reference=private&mobile=private",ip:"192.0.2.2"})).status === 400, "query credentials rejected");
  for (const method of ["GET","HEAD","PUT","DELETE","OPTIONS"]) {
    r = await lookup(credentials, {method,ip:"192.0.2.2"});
    check(r.status === 405 && r.headers.get("allow") === "POST", `${method} cannot retrieve`);
  }
  check((await fetch(`${base}/complaints`)).status === 404, "no public complaint list");
  check((await fetch(`${base}/complaints/${credentials.reference}`)).status === 404, "reference alone cannot retrieve");
  check((await fetch(`${base}/storage/objects/${marker}`)).status === 404, "no public attachment access");

  // Reading the live row, never a separate tracking copy. No real records changed.
  const updatedDate = new Date("2026-02-03T04:05:06Z");
  await db.update(complaints).set({createdAt: updatedDate, remarks:"Changed internal remarks"}).where(eq(complaints.id, row.id));
  data = await (await lookup(credentials)).json();
  check(data.createdAt === updatedDate.toISOString(), "fresh lookup reads persisted record changes");
  for (const status of ["Open", "In Progress", "Resolved"]) {
    check(LookupComplaintResponse.safeParse({...data, status}).success, `contract supports ${status}`);
  }
  // Session-local fixture snapshots, not alterations to shared tables or their
  // Open-only constraint. Exercise the exact production reader with persisted
  // status transitions while the admin module is developed independently.
  await db.transaction(async tx => {
    await tx.execute(sql`CREATE TEMP TABLE light_poles ON COMMIT DROP AS SELECT * FROM public.light_poles WHERE id = ${pole.id}`);
    await tx.execute(sql`CREATE TEMP TABLE complaints ON COMMIT DROP AS SELECT * FROM public.complaints WHERE id = ${row.id}`);
    for (const status of ["Open", "In Progress", "Resolved", "Open"]) {
      await tx.update(complaints).set({status, remarks:`Private lifecycle ${marker}`}).where(eq(complaints.id,row.id));
      const current = await readTrackedComplaint({reference:credentials.reference,mobile:input.mobile},tx);
      check(current.status === status, `production reader sees persisted ${status}`);
      check(Object.keys(current).sort().join(",") === "createdAt,poleCode,reference,status", "lifecycle retains exact privacy allowlist");
    }
    await tx.update(complaints).set({mobile:"9876543210"}).where(eq(complaints.id,row.id));
    check((await readTrackedComplaint({reference:credentials.reference,mobile:"9876543210"},tx)).status === "Open", "saved local mobile works without country code inference");
  });
  // Shared reference limit, even when an attacker changes their IP each time.
  for (let n=0; n<11; n++) r = await lookup(credentials, {ip:`198.51.100.${n+1}`});
  check(r.status === 429 && Number(r.headers.get("retry-after")) > 0, "per-reference limit spans IPs");
  // Rotating references must not evade the aggregate per-IP budget.
  for (let n=0; n<61; n++) r = await lookup({reference:`CMP-1901-${String(n).padStart(5,"0")}`,mobile:"9876543210"},{ip:"203.0.113.1"});
  check(r.status === 429 && Number(r.headers.get("retry-after")) > 0, "IP limit spans references");
  const source = readFileSync(new URL("../../artifacts/api-server/src/app.ts", import.meta.url),"utf8");
  check(source.includes('req.url?.startsWith("/api/complaints/lookup") ? "/api/complaints/lookup"'), "tracking request path and query credentials redacted");
  const route = readFileSync(new URL("../../artifacts/api-server/src/routes/complaint-tracking.ts", import.meta.url),"utf8");
  check(!route.includes("req.log.error({") && !route.includes("console."), "tracking errors never log raw SQL/body");
  // Unauthenticated /admin/* returns 401 even for missing routes: inspect the
  // mounted modules rather than misreporting that authorization response.
  const routes = readFileSync(new URL("../../artifacts/api-server/src/routes/index.ts", import.meta.url),"utf8");
  check(!routes.includes("adminComplaints") && !routes.includes("admin-complaints"), "admin complaint module not mounted in this branch");
  const select = db.select;
  try {
    db.select = () => { throw new Error(`private SQL ${credentials.mobile}`); };
    r = await lookup({reference:"CMP-1902-00001",mobile:"9876543210"},{ip:"192.0.2.3"});
    check(r.status === 503 && (await r.text()) === '{"error":"Lookup is temporarily unavailable. Please try again."}', "database failures return safe retry response");
  } finally { db.select = select; }
  console.log(`PASS: ${checks} tracking privacy/verification checks. SKIP admin status lifecycle: endpoints and three-status database constraint are not available in this branch. No real complaints modified.`);
} finally {
  if (pole) {
    const rows = await db.select({id:complaints.id}).from(complaints).where(eq(complaints.poleId,pole.id));
    for (const row of rows) {
      await db.delete(complaintAttachments).where(eq(complaintAttachments.complaintId,row.id));
      await db.delete(complaints).where(eq(complaints.id,row.id));
    }
    await db.delete(lightPoles).where(eq(lightPoles.id,pole.id));
  }
  await new Promise(resolve => server.close(resolve));
  await pool.end();
}
