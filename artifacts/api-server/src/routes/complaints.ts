import { Router, type IRouter } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { and, asc, eq, ilike, isNull } from "drizzle-orm";
import { db, lightPoles } from "@workspace/db";
import { GetComplaintPoleOptionsQueryParams, GetComplaintPoleOptionsResponse, GetComplaintPoleParams, GetComplaintPoleResponse, SubmitComplaintHeader } from "@workspace/api-zod";
import { ComplaintError, MAX_PHOTO, parseComplaint, validatePhoto } from "../lib/complaint-validation";
import { registerComplaint, hash } from "../lib/complaints";

const router: IRouter = Router();
router.use(["/complaints", "/complaint-poles"], (_req, res, next) => {
  res.set("Cache-Control", "no-store, private"); next();
});
const eligible = and(isNull(lightPoles.deletedAt), eq(lightPoles.operationalStatus, "Active"));
router.get("/complaint-poles/options", async (req, res): Promise<void> => {
  const p = GetComplaintPoleOptionsQueryParams.safeParse(req.query);
  if (!p.success) { res.status(400).json({ error: "Invalid location filters." }); return; }
  const { zone, ward, street, search } = p.data;
  const zones = await db.selectDistinct({ v: lightPoles.zone }).from(lightPoles).where(eligible).orderBy(asc(lightPoles.zone));
  const wards = zone ? await db.selectDistinct({ v: lightPoles.ward }).from(lightPoles).where(and(eligible, eq(lightPoles.zone, zone))).orderBy(asc(lightPoles.ward)) : [];
  const streets = zone && ward ? await db.selectDistinct({ v: lightPoles.street }).from(lightPoles).where(and(eligible, eq(lightPoles.zone, zone), eq(lightPoles.ward, ward))).orderBy(asc(lightPoles.street)) : [];
  const poles = zone && ward && street ? await db.select().from(lightPoles).where(and(eligible, eq(lightPoles.zone, zone), eq(lightPoles.ward, ward), eq(lightPoles.street, street), search ? ilike(lightPoles.poleCode, `%${search.replace(/[\\%_]/g, "\\$&")}%`) : undefined)).orderBy(asc(lightPoles.id)).limit(100) : [];
  res.json(GetComplaintPoleOptionsResponse.parse({ zones:zones.map(x=>x.v),wards:wards.map(x=>x.v),streets:streets.map(x=>x.v),poles }));
});
router.get("/complaint-poles/:code", async (req, res): Promise<void> => {
  const p = GetComplaintPoleParams.safeParse(req.params);
  if (!p.success) { res.status(404).json({ error: "Use the printed pole code, not an internal ID." }); return; }
  const [pole] = await db.select().from(lightPoles).where(eq(lightPoles.poleCode, p.data.code));
  if (!pole) { res.status(404).json({ error: "Light pole not found." }); return; }
  if (pole.deletedAt) { res.status(410).json({ error: "This pole is archived and cannot accept complaints." }); return; }
  if (pole.operationalStatus !== "Active") { res.status(409).json({ error: `This pole is ${pole.operationalStatus}. Only Active poles accept complaints.` }); return; }
  res.json(GetComplaintPoleResponse.parse(pole));
});
const limiter = rateLimit({
  windowMs:15*60*1000,limit:20,standardHeaders:"draft-8",legacyHeaders:false,
  message:{ error:"Too many submission attempts. Please retry the same submission after 15 minutes." },
});
const upload = multer({ storage:multer.memoryStorage(),limits:{fileSize:MAX_PHOTO,files:1,fields:9,fieldSize:8192,parts:10,fieldNameSize:50} }).single("photo");
router.post("/complaints", limiter, (req, res, next) => {
  const origin = req.get("origin");
  const hosts = [req.get("host"),req.get("x-forwarded-host")?.split(",")[0]?.trim()];
  let foreign = false;
  try { if (origin) foreign = !hosts.includes(new URL(origin).host); } catch { foreign = true; }
  if (foreign || req.get("sec-fetch-site") === "cross-site" || req.get("x-lighttrack-request") !== "complaint") {
    res.status(403).json({error:"Submit complaints from the LightTrack registration form."}); return;
  }
  if (!req.is("multipart/form-data")) { res.status(415).json({error:"Send complaint details as multipart form data."}); return; }
  if (!SubmitComplaintHeader.safeParse({"Idempotency-Key":req.get("idempotency-key"),"X-LightTrack-Request":req.get("x-lighttrack-request")}).success) { res.status(400).json({error:"A valid submission UUID is required."}); return; }
  upload(req,res, err => {
    if (err) { res.status(err instanceof multer.MulterError && err.code.startsWith("LIMIT_") ? 413 : 400).json({error:"Choose at most one JPEG, PNG or WebP photo up to 5 MiB and keep details within the field limits."}); return; }
    next();
  });
}, async (req, res): Promise<void> => {
  try {
    const values = parseComplaint(req.body ?? {});
    const image = await validatePhoto(req.file);
    const photo = image && req.file ? {...image,originalHash:hash(req.file.buffer)} : undefined;
    res.json(await registerComplaint(values, req.get("idempotency-key")!.toLowerCase(), photo));
  } catch (err) {
    if (err instanceof ComplaintError) { res.status(err.status).json({error:err.message,...(err.fields ? {fields:err.fields} : {})}); return; }
    // Never log database error objects: they may contain contact values/SQL.
    req.log.error("Complaint submission failed. Retry with the same submission key.");
    res.status(503).json({error:"We could not confirm your submission. Retry with the same details and submission key to avoid duplicates."});
  }
});
export default router;
