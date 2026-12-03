// Owned PostgreSQL fixtures only. Run: pnpm --filter @workspace/scripts exec tsx src/test-reports.mjs
import assert from "node:assert/strict";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { pool } from "../../lib/db/src/index.ts";
import { cleanupFixtureComplaints } from "./complaint-test-cleanup.mjs";
import { captureReport, reportWindow, pageTable, REPORT_LIMIT } from "../../artifacts/api-server/src/lib/reports.ts";
import { storeReport, readReport, clearReports } from "../../artifacts/api-server/src/lib/report-captures.ts";
import { reportCsv, reportHtml, reportXlsx, reportPdf } from "../../artifacts/api-server/src/lib/report-exports.ts";
const require = createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url));
const ExcelJS = require("exceljs");
const run = randomUUID().slice(0,8), zone = `Reports fixture ${run}`, ward = `Same ward ${run}`;
const poles = [], admins = [];
let cookie = "", checks = 0;
const check = (test,label) => { assert.ok(test,label); checks++; };
const base = "http://localhost:80/api";
const request = (path,options={}) => fetch(base+path,{...options,headers:{...(cookie?{cookie}:{}),...options.headers}});
const json = async (path,options={}) => {
  const r = await request(path,options);
  assert.equal(r.status,200,`${path}: ${await r.clone().text()}`);
  check(r.headers.get("cache-control")?.includes("no-store"),"private no-store");
  return r.json();
};
const filters = {period:"custom",from:"2026-06-01",to:"2026-06-30",zone};
const apiCapture = f => json("/admin/reports/preview",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(f)});
const metric = (v,label) => v.metrics.find(m=>m.label===label)?.value;
const perf = (v,label) => v.performance.find(m=>m.label===label)?.value;
const page = (id,section,extra={}) => json("/admin/reports/page?"+new URLSearchParams({captureId:id,section,...extra}));
let temp;
try {
  for (const path of ["/admin/reports/options","/admin/reports/page","/admin/reports/download"]) {
    const r = await request(path);
    check(r.status===401 && r.headers.get("cache-control")?.includes("no-store"),"anonymous denied private");
  }
  for (const role of ["admin","viewer"]) {
    const {rows:[a]} = await pool.query(`INSERT INTO administrators(email,name,role,password_hash) VALUES($1,'Owned Reports Tester',$2,'not-a-login-hash') RETURNING id`,[`reports-${role}-${run}@example.invalid`,role]);
    admins.push(a.id);
  }
  const token = randomBytes(32).toString("hex");
  const hash = t => createHash("sha256").update(t).digest("hex");
  await pool.query("INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[hash(token),admins[0]]);
  cookie=`lighttrack_session=${token}`;
  for (let i=0;i<4;i++) {
    const {rows:[p]} = await pool.query(`INSERT INTO light_poles(zone,ward,street,address,latitude,longitude,installation_date,operational_status,is_demo,deleted_at)
      VALUES($1,$2,$3,'Owned report test address',19,73,'2026-01-01','Active',true,$4) RETURNING id,pole_code`,
      [i===3?zone+" other":zone,ward,i===1?"Other street":"Report street",i===2?new Date():null]);
    poles.push(p);
  }
  const add = async (i,status,priority="Low",category="Other",created="2026-06-15T12:00:00Z",resolved=null,name="Owned report citizen") => {
    const {rows:[c]} = await pool.query(`INSERT INTO complaints(pole_id,category,priority,status,remarks,citizen_name,mobile,email,
      idempotency_key,payload_hash,created_at,resolved_at,resolved_by) VALUES($1,$2,$3,$4,'SECRET-REPORT-REMARK',$5,'9876543210','secret-report@example.invalid',$6,$7,$8,$9,$10) RETURNING id,complaint_code`,
      [poles[i].id,category,priority,status,name,randomUUID(),"a".repeat(64),created,resolved,status==="Resolved"?admins[0]:null]);
    return c;
  };
  for (let i=0;i<28;i++) await add(0,"Open",i===0?"Emergency":"Low","Other",i===0?"2026-06-01T00:00:00Z":"2026-06-15T12:00:00Z",null,i===0?'=HYPERLINK("bad")':i===1?'सीता <script>alert(1)</script>, "test"':"Owned report citizen");
  await add(0,"Resolved","High","Dim Light","2026-06-30T23:59:59.999Z","2026-07-01T01:59:59.999Z");
  await add(1,"In Progress","Emergency","Exposed Wiring");
  await add(1,"Resolved","Emergency","Other","2026-06-15T12:00:00Z","2026-06-15T16:00:00Z");
  await add(2,"Open","High"); // archived complaint retained
  const reopened = await add(2,"Open","Low");
  await pool.query(`INSERT INTO complaint_history(complaint_id,actor_id,type,old_value,new_value,remarks,actor_type,actor_name)
    VALUES($1,$2,'status','Resolved','Open','Owned reopened fixture','administrator','Owned Reports Tester')`,[reopened.id,admins[0]]);
  await pool.query(`INSERT INTO complaint_history(complaint_id,type,old_value,new_value,actor_type,actor_name)
    VALUES($1,'status','Open','In Progress','system','Owned Fixture'),($1,'status','In Progress','Resolved','system','Owned Fixture')`,[reopened.id]);
  await add(0,"Resolved","Low","Other","2026-06-15T12:00:00Z","2026-06-15T11:00:00Z"); // invalid duration excluded
  await add(0,"Open","Low","Other","2026-05-31T23:59:59.999Z");
  await add(0,"Open","Low","Other","2026-07-01T00:00:00Z");
  await add(3,"Open");
  const options = await json("/admin/reports/options");
  check(options.locations.some(l=>l.zone===zone && l.ward===ward),"actual filter geography");
  const v = await apiCapture(filters);
  check(metric(v,"Total Complaints")===34,"inclusive UTC dates and archived complaints");
  check(metric(v,"Total Light Poles (location scope)")===2,"inventory excludes archives");
  check(metric(v,"Open")===30 && metric(v,"In Progress")===1 && metric(v,"Resolved")===3,"current lifecycle counts");
  check(metric(v,"Resolution Percentage")===3/34*100,"zero-safe current resolution percentage");
  check(perf(v,"Pending (Open + In Progress)")===31 && perf(v,"Unresolved Emergency complaints")===2,"pending/emergency exclude resolved");
  check(perf(v,"Excluded missing/invalid resolution timestamps")===1 && perf(v,"Average resolution (hours)")===3,"actual current duration only");
  check(perf(v,"Fastest resolution (hours)")===2 && perf(v,"Longest resolution (hours)")===4,"duration extrema");
  check(v.table.total===34 && v.table.rows.length===25,"bounded first page");
  check((await page(v.captureId,"complaints",{page:"2"})).rows.length===9,"second page covers remainder");
  const wards = await page(v.captureId,"wards");
  check(wards.total===1 && wards.rows[0].cells[2]===2 && wards.rows[0].cells[3]===34,"ward aggregation aligned");
  check((await page(v.captureId,"poles")).total===3,"pole table includes archives not unrelated poles");
  for (const [section,n] of [["priorities",4],["statuses",3],["categories",7]]) check((await page(v.captureId,section)).total===n,"every enum including zeros");
  check(v.charts[4].points.length===30 && v.charts[4].points.reduce((s,p)=>s+p.count,0)===34 && v.charts[4].points.some(p=>p.count===0),"zero-filled trends align");
  const direct = await captureReport({...filters,category:"Exposed Wiring",priority:"Low"});
  check(metric(direct.view,"Total Complaints")===0 && metric(direct.view,"Total Light Poles (location scope)")===2 && metric(direct.view,"Resolution Percentage")===null,"same complaint predicates and independent inventory, zero denominator");
  const combined = await captureReport({...filters,ward,street:"Other street",category:"Exposed Wiring",priority:"Emergency",status:"In Progress",poleCode:poles[1].pole_code});
  check(metric(combined.view,"Total Complaints")===1 && metric(combined.view,"Total Light Poles (location scope)")===1,"all filters combine");
  const grouped = await captureReport({...filters,zone:undefined});
  check(grouped.tables.wards.rows.filter(r=>r.cells[1]===ward).length===2,"same ward names in different zones stay distinct");
  const empty = await captureReport({...filters,zone:zone+"' OR true --"});
  check(empty.tables.complaints.total===0 && perf(empty.view,"Average resolution (hours)")===null,"parameterized SQL and N/A absent durations");
  const captured = await captureReport(filters);
  const before = reportCsv(captured,"complaints");
  await pool.query("UPDATE complaints SET citizen_name='CHANGED OWNED FIXTURE' WHERE id=$1",[reopened.id]);
  check(reportCsv(captured,"complaints")===before,"frozen captured values");
  const later = await page(v.captureId,"complaints",{size:"100",sort:"0",direction:"asc"});
  check(later.rows.length===34 && !JSON.stringify(later).includes("CHANGED OWNED FIXTURE"),"API capture consistent after database edit");
  const privacy = JSON.stringify(captured);
  for (const privateValue of ["9876543210","secret-report@example.invalid","SECRET-REPORT-REMARK","citizenLatitude","storagePath"]) check(!privacy.includes(privateValue),"private fields omitted");
  check(!JSON.stringify(captured.tables.wards).includes("Owned report citizen"),"citizen names only in complaint detail");
  for (const f of [{period:"custom",from:"2026-02-30",to:"2026-03-01"},{period:"today",from:"2026-01-01"},{period:"custom",from:"2026-06-02",to:"2026-06-01"}]) assert.throws(()=>reportWindow(f),RangeError);
  const now = new Date("2026-03-01T01:00:00Z");
  check(reportWindow({period:"lastMonth"},now).from==="2026-02-01" && reportWindow({period:"lastMonth"},now).to==="2026-02-28","last calendar month");
  check(reportWindow({period:"month"},now).to==="2026-03-31","this calendar month");
  for (const [period,days] of [["today",1],["7d",7],["30d",30],["90d",90]]) {
    const w=reportWindow({period},now); check((w.end-w.start)/86400000===days,"UTC preset length");
  }
  const sorted = pageTable(captured.tables.complaints,1,100,8,"desc");
  check(sorted.rows[0].cells[8]==="2026-06-30T23:59:59.999Z","deterministic date sorting");
  for (const f of [{...filters,status:"Closed"},{...filters,unexpected:"injected"},{...filters,zone:["x"]},{...filters,from:"2026-02-30"}]) {
    const r = await request("/admin/reports/preview",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(f)});
    check(r.status===400,"invalid filters rejected");
  }
  for (const extra of [{page:"0"},{size:"101"},{sort:"20"},{direction:"DROP"},{section:"private"}]) {
    check((await request("/admin/reports/page?"+new URLSearchParams({captureId:v.captureId,section:"complaints",...extra}))).status===400,"invalid page/sort rejected");
  }
  for (const format of ["xlsx","pdf","csv","html"]) {
    const response = await request("/admin/reports/download?"+new URLSearchParams({captureId:v.captureId,section:"complaints",format}));
    check(response.status===200 && response.headers.get("cache-control").includes("no-store"),`authorized full ${format}`);
    const bytes=Buffer.from(await response.arrayBuffer());
    if (format==="xlsx") {
      const book=new ExcelJS.Workbook(); await book.xlsx.load(bytes);
      const sheet=book.worksheets.find(s=>s.name==="Complaint Summary");
      check(sheet.rowCount===35 && sheet.getCell("I2").value instanceof Date,"real workbook full rows typed dates");
      const cells=[]; sheet.eachRow(r=>r.eachCell(c=>cells.push(c.value)));
      check(cells.some(c=>typeof c==="string"&&c.startsWith("=HYPERLINK")) && !cells.some(c=>c&&typeof c==="object"&&"formula" in c),"XLSX user input is literal text");
    }
    if (format==="csv") check(bytes.toString("utf8").includes(`"'=HYPERLINK(""bad"")"`) && bytes.toString("utf8").includes("सीता"),"CSV UTF-8, escaping, formula protection");
    if (format==="html") check(bytes.toString().includes("&lt;script&gt;") && !bytes.toString().includes("<script>alert") && bytes.toString().includes("window.print()"),"escaped isolated full print HTML");
    if (format==="pdf") {
      temp=await mkdtemp("/tmp/report-pdf-");
      await writeFile(temp+"/report.pdf",bytes);
      const text=execFileSync("pdftotext",["-layout",temp+"/report.pdf","-"],{encoding:"utf8"});
      check(bytes.subarray(0,4).toString()==="%PDF" && text.includes("Nagarjyot") && text.includes("Page 1 of"),"real PDF metadata and pages");
      check(text.includes(poles[2].pole_code),"PDF includes archived rows beyond first table page");
    }
  }
  check(reportHtml(captured,"wards").includes("Registered poles (location scope)"),"print scope distinction");
  const token2=randomBytes(32).toString("hex");
  await pool.query("INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[hash(token2),admins[1]]);
  const other=await request("/admin/reports/options",{headers:{cookie:`lighttrack_session=${token2}`}});
  check(other.status===403,"non-admin blocked");
  await pool.query("UPDATE administrators SET role='admin' WHERE id=$1",[admins[1]]);
  check((await request("/admin/reports/page?"+new URLSearchParams({captureId:v.captureId,section:"complaints"}),{headers:{cookie:`lighttrack_session=${token2}`}})).status===410,"capture session bound");
  const old=captureReport({...filters,status:"Resolved"});
  const oldData=await old;
  oldData.view.expiresAt=new Date(0).toISOString();
  const expired=storeReport("owned-unit-token",oldData);
  assert.throws(()=>readReport("owned-unit-token",expired.view.captureId),/expired/);
  clearReports("owned-unit-token");
  await json("/auth/logout",{method:"POST"});
  check((await request("/admin/reports/download?"+new URLSearchParams({captureId:v.captureId,section:"complaints",format:"csv"}))).status===401,"logout invalidates downloads");
  await pool.query("UPDATE admin_sessions SET expires_at=now()-interval '1 second' WHERE admin_id=$1",[admins[1]]);
  check((await request("/admin/reports/options",{headers:{cookie:`lighttrack_session=${token2}`}})).status===401,"expired session denied");
  check(REPORT_LIMIT===10000,"documented cap");
  // Test the duration predicate against legacy missing timestamps without relaxing live constraints.
  const {rows:[legacy]}=await pool.query(`WITH legacy(status,created_at,resolved_at) AS (VALUES
    ('Resolved',now(),NULL::timestamptz),('Open',now(),now()+interval '2 hours'),
    ('Resolved',now(),now()+interval '4 hours'))
    SELECT avg(extract(epoch FROM (resolved_at-created_at))/3600) FILTER(WHERE status='Resolved' AND resolved_at>=created_at)::float8 AS hours,
    count(*) FILTER(WHERE status='Resolved' AND (resolved_at IS NULL OR resolved_at<created_at))::int AS excluded FROM legacy`);
  check(legacy.hours===4 && legacy.excluded===1,"legacy missing/reopened timestamps excluded");
  await pool.query(`INSERT INTO complaints(pole_id,category,priority,status,remarks,citizen_name,mobile,idempotency_key,payload_hash,created_at)
    SELECT $1,'Other','Low','Open','Owned cap fixture','Owned cap citizen','9876543210',gen_random_uuid(),repeat('a',64),'2026-06-15'::timestamptz FROM generate_series(1,10001)`,[poles[0].id]);
  await assert.rejects(()=>captureReport(filters),e=>e.status===413 && /no rows were truncated/.test(e.message));
  checks++;
  console.log(`Reports: ${checks} assertions passed.`);
} finally {
  if(temp) await rm(temp,{recursive:true,force:true});
  const fixtureComplaints = await pool.query("SELECT id FROM complaints WHERE pole_id=ANY($1::int[])",[poles.map(p=>p.id)]);
  await cleanupFixtureComplaints(fixtureComplaints.rows.map(c=>c.id),poles.map(p=>p.id));
  await pool.query("DELETE FROM light_poles WHERE id=ANY($1::int[])",[poles.map(p=>p.id)]);
  await pool.query("DELETE FROM administrators WHERE id=ANY($1::int[])",[admins]);
  await pool.end();
}
