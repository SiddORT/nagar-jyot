// Run: pnpm --filter @workspace/scripts exec tsx src/test-complaints.mjs
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { db, pool, lightPoles, complaints, complaintAttachments, complaintPhotoStaging } from "../../lib/db/src/index.ts";
import { registerComplaint } from "../../artifacts/api-server/src/lib/complaints.ts";
import { parseComplaint, validatePhoto } from "../../artifacts/api-server/src/lib/complaint-validation.ts";
import { cleanupComplaintPhotos, photoStore } from "../../artifacts/api-server/src/lib/complaint-storage.ts";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const sharp = require("sharp");
const { eq, inArray, sql } = require("drizzle-orm");
const run = randomUUID().slice(0,8);
const zone = `Complaint integration ${run}`;
const fixtures = [];
const keys = [];
const counts = { assertions: 0 };
function check(v, message) { assert.ok(v, message); counts.assertions++; }
const images = {};
for (const format of ["jpeg","png","webp"]) {
  images[format] = await sharp({create:{width:16,height:12,channels:3,background:"#164e50"}}).toFormat(format).toBuffer();
}
const values = (poleCode, extra={}) => parseComplaint({poleCode,category:"Light Not Working",priority:"Medium",remarks:"Integration test fault",citizenName:"Test Citizen",mobile:"+91 (98765) 43210",...extra});
const objects = new Map();
const fakeStore = {
  newKey: () => { const key=`/test-private/${run}/${randomUUID()}`; keys.push(key); return key; },
  save: async (key,bytes) => { objects.set(key,bytes); },
  remove: async key => { objects.delete(key); },
};
const photo = {
  bytes: images.jpeg,originalHash:createHash("sha256").update(images.jpeg).digest("hex"),
  contentType:"image/jpeg",width:16,height:12,
};
let httpAttempts=0;
async function submit(fields, file, options={}) {
  const form = new FormData();
  for (const [k,v] of Object.entries(fields)) if (v !== null && v !== undefined) form.set(k,String(v));
  if (file) form.set("photo",new Blob([file.bytes],{type:file.type}),file.name ?? "photo.jpg");
  httpAttempts++;
  return fetch("http://localhost:80/api/complaints",{
    method:"POST",headers:{"Idempotency-Key":options.key ?? randomUUID(),"X-LightTrack-Request":"complaint",...options.headers},body:form,
  });
}
async function get(path) { return fetch(`http://localhost:80/api${path}`); }
try {
  for (const status of ["Active","Inactive","Under Maintenance"]) {
    const [pole] = await db.insert(lightPoles).values({
      zone,ward:"Test Ward",street:"Test Street",address:"Fictional test address",latitude:18.9322,longitude:72.8264,
      installationDate:"2026-01-01",operationalStatus:status,isDemo:true,
    }).returning();
    fixtures.push(pole);
  }
  const [active,inactive,maintenance]=fixtures;
  const base=values(active.poleCode);
  check(base.mobile==="+919876543210","international mobile normalizes");
  check(values(active.poleCode,{mobile:"98765-43210"}).mobile==="9876543210","local mobile normalizes");
  for (const invalid of [{remarks:" "},{remarks:"a".repeat(2001)},{citizenName:" "},{mobile:"123"},{email:"bad"},{citizenLatitude:"18.2"},{citizenLatitude:"91",citizenLongitude:"72"},{citizenLatitude:"",citizenLongitude:""},{category:"Invalid"},{priority:"Critical"},{unexpected:"x"}]) {
    assert.throws(()=>values(active.poleCode,invalid)); counts.assertions++;
  }
  for (const format of ["jpeg","png","webp"]) {
    const decoded=await validatePhoto({buffer:images[format],size:images[format].length,mimetype:`image/${format}`});
    check(decoded.width===16 && decoded.height===12,`${format} fully decoded`);
  }
  await assert.rejects(()=>validatePhoto({buffer:images.png,size:images.png.length,mimetype:"image/jpeg"})); counts.assertions++;
  await assert.rejects(()=>validatePhoto({buffer:Buffer.from("not image"),size:9,mimetype:"image/png"})); counts.assertions++;
  await assert.rejects(()=>validatePhoto({buffer:images.png.subarray(0,40),size:40,mimetype:"image/png"})); counts.assertions++;

  // Every category/priority, with parallel, sequence-backed references.
  const categories=["Light Not Working","Light Flickering","Dim Light","Pole Damaged","Exposed Wiring","Pole Missing","Other"];
  const results=await Promise.all(categories.flatMap(category=>["Low","Medium","High","Emergency"].map(priority=>registerComplaint({...base,category,priority},randomUUID()))));
  check(new Set(results.map(x=>x.reference)).size===28,"28 parallel submissions have unique references");
  check(results.every(x=>/^CMP-\d{4}-\d{5,}$/.test(x.reference)&&x.status==="Open"),"reference/status valid for every category/priority");
  const retryKey=randomUUID();
  const retries=await Promise.all(Array.from({length:8},()=>registerComplaint(base,retryKey)));
  check(new Set(retries.map(x=>x.reference)).size===1,"8 parallel retries produce one complaint");
  await assert.rejects(()=>registerComplaint({...base,remarks:"Changed"},retryKey),e=>e.status===409); counts.assertions++;
  for (const pole of [inactive,maintenance]) {
    await assert.rejects(()=>registerComplaint(values(pole.poleCode),randomUUID()),e=>e.status===409); counts.assertions++;
  }
  await assert.rejects(()=>registerComplaint(values("999999"),randomUUID()),e=>e.status===404); counts.assertions++;

  const before=await db.select().from(complaints).where(eq(complaints.poleId,active.id));
  const withPhoto=await registerComplaint(base,randomUUID(),photo,fakeStore);
  check(objects.size===1,"photo object persisted");
  await assert.rejects(()=>registerComplaint(base,randomUUID(),{...photo,width:-1},fakeStore)); counts.assertions++;
  check(objects.size===1,"transaction failure removed orphan upload");
  const after=await db.select().from(complaints).where(eq(complaints.poleId,active.id));
  check(after.length===before.length+1,"failed attachment transaction rolled back complaint");
  await assert.rejects(()=>registerComplaint(base,randomUUID(),photo,{...fakeStore,save:async()=>{throw new Error("storage down");}}),e=>e.status===503); counts.assertions++;
  check(objects.size===1,"storage failure left no orphan");

  // Hold a photo write open; a concurrent pole update must wait for commit.
  let release; const gate=new Promise(r=>{release=r;}); let entered;
  const inStore=new Promise(r=>{entered=r;});
  const registering=registerComplaint(base,randomUUID(),photo,{...fakeStore,save:async(k,b)=>{entered();await gate;objects.set(k,b);}});
  await inStore;
  let updated=false;
  const updating=db.update(lightPoles).set({operationalStatus:"Inactive"}).where(eq(lightPoles.id,active.id)).then(()=>{updated=true;});
  await delay(100); check(!updated,"eligibility is locked until complaint commit");
  release(); await registering; await updating;
  await assert.rejects(()=>registerComplaint(base,randomUUID()),e=>e.status===409); counts.assertions++;
  check((await registerComplaint(base,retryKey)).reference===retries[0].reference,"retry works even after pole eligibility changes");
  await db.update(lightPoles).set({operationalStatus:"Active"}).where(eq(lightPoles.id,active.id));
  const stale=fakeStore.newKey();objects.set(stale,Buffer.from("orphan"));
  await db.insert(complaintPhotoStaging).values({storageKey:stale,createdAt:new Date(Date.now()-25*3600*1000)});
  // The cleanup routine is global. Never let this test remove another run's
  // staging ledger entries (including attached objects or old user uploads).
  const agedStaging=await db.select().from(complaintPhotoStaging).where(sql`${complaintPhotoStaging.createdAt} < now() - interval '24 hours'`);
  if (agedStaging.every(row=>keys.includes(row.storageKey))) {
    await cleanupComplaintPhotos(fakeStore); check(!objects.has(stale),"durable cleanup removes old crash orphan");
  } else {
    console.log("SKIP global orphan cleanup: unrelated aged staging entries exist; left unchanged.");
  }

  const options=await (await get(`/complaint-poles/options?zone=${encodeURIComponent(zone)}&ward=Test%20Ward&street=Test%20Street`)).json();
  check(options.poles.length===1&&options.poles[0].poleCode===active.poleCode,"cascade selects only eligible poles");
  check(Object.keys(options.poles[0]).every(k=>!["id","remarks","statusChangeReason","citizenName","mobile","email"].includes(k)),"lookup allowlist protects private fields");
  check((await get(`/complaint-poles/${inactive.poleCode}`)).status===409,"inactive QR rejected");
  check((await get(`/complaint-poles/${maintenance.poleCode}`)).status===409,"maintenance QR rejected");
  await db.update(lightPoles).set({deletedAt:new Date()}).where(eq(lightPoles.id,inactive.id));
  check((await get(`/complaint-poles/${inactive.poleCode}`)).status===410,"archived QR explained");
  check((await get("/complaint-poles/999999")).status===404,"internal database IDs are not accepted");
  check((await get(`/poles/${maintenance.poleCode}`)).status===200,"existing scanned maintenance pole remains viewable");
  check((await get("/complaints")).status===404,"no public complaint listing");
  check((await get("/storage/objects/anything")).status===404,"no public photo directory");
  check((await get("/admin/poles")).status===401,"admin remains protected");
  const key=randomUUID();
  const successful=await submit(base,null,{key});
  check(successful.status===200,`HTTP submit works: ${successful.status} ${successful.status!==200 ? await successful.clone().text() : ""}`);
  const c=await successful.json();
  check(Object.keys(c).sort().join(",")==="category,createdAt,poleCode,priority,reference,status","confirmation exposes no PII");
  check((await (await submit(base,null,{key})).json()).reference===c.reference,"HTTP retry same result");
  check((await submit({...base,remarks:"different"},null,{key})).status===409,"HTTP mismatched retry rejected");
  check((await submit(base,null,{headers:{origin:"https://evil.example"}})).status===403,"foreign origin rejected");
  const untrusted = await submit(base,null,{headers:{"X-LightTrack-Request":""}});
  check(untrusted.status===403,"simple cross-site form cannot submit");
  check((await untrusted.json()).error==="Submit complaints from the Nagarjyot registration form.","rejected form uses current portal branding");
  check((await submit(base,null,{headers:{"Idempotency-Key":"invalid"}})).status===400,"invalid retry key rejected");
  check((await submit({...base,mobile:"123"})).status===400,"HTTP validation enforced");
  for (const format of ["jpeg","png","webp"]) {
    const r=await submit({...base,email:"citizen@example.invalid",citizenLatitude:19,citizenLongitude:73},{bytes:images[format],type:`image/${format}`});
    check(r.status===200,`${format} saved to real durable storage: ${r.status} ${r.status!==200 ? await r.text() : ""}`);
  }
  check((await submit(base,{bytes:images.png,type:"image/jpeg"})).status===400,"spoofed photo rejected");
  check((await submit(base,{bytes:Buffer.from("<svg/>"),type:"image/svg+xml"})).status===400,"disallowed type rejected");
  check((await submit(base,{bytes:Buffer.from("broken"),type:"image/png"})).status===400,"undecodable photo rejected");
  check((await submit(base,{bytes:Buffer.alloc(5*1024*1024+1),type:"image/png"})).status===413,"oversized photo rejected");
  const saved=await db.select().from(complaintAttachments).innerJoin(complaints,eq(complaintAttachments.complaintId,complaints.id)).where(eq(complaints.poleId,active.id));
  check(saved.filter(x=>!x.complaint_attachments.storageKey.startsWith("/test-private")).length===3,"three real attachment metadata rows persisted");
  const gps=await db.select().from(complaints).where(eq(complaints.poleId,active.id));
  check(gps.some(x=>x.citizenLatitude===19&&x.citizenLongitude===73),"supplementary GPS persisted");
  const [official]=await db.select().from(lightPoles).where(eq(lightPoles.id,active.id));
  check(official.latitude===active.latitude&&official.longitude===active.longitude,"citizen GPS never moves official location");
  while (httpAttempts<20) await submit({...base,mobile:"invalid"});
  check((await submit(base)).status===429,"21st request rate limited before multipart processing");
  console.log(`PASS: ${counts.assertions} complaint checks, 28 category/priority combinations, concurrency, cleanup, privacy, real private storage, and rate limiting.`);
} finally {
  const ids=fixtures.map(x=>x.id);
  if (ids.length) {
    const rows=await db.select({id:complaints.id}).from(complaints).where(inArray(complaints.poleId,ids));
    if (rows.length) {
      const cids=rows.map(x=>x.id);
      const attachments=await db.select().from(complaintAttachments).where(inArray(complaintAttachments.complaintId,cids));
      for (const a of attachments) if (!a.storageKey.startsWith("/test-private")) await photoStore.remove(a.storageKey);
      await db.delete(complaintAttachments).where(inArray(complaintAttachments.complaintId,cids));
      await db.delete(complaints).where(inArray(complaints.id,cids));
    }
    await db.delete(lightPoles).where(inArray(lightPoles.id,ids));
  }
  if(keys.length) await db.delete(complaintPhotoStaging).where(inArray(complaintPhotoStaging.storageKey,keys));
  await pool.end();
}
