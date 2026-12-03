import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, or, eq, ilike, isNull, count, asc, inArray } from "drizzle-orm";
import { ZipArchive } from "archiver";
import { db, lightPoles } from "@workspace/db";
import {
  ListPolesQueryParams, ListPolesResponse, CreatePoleBody, CreatePoleResponse,
  GetPoleParams, GetPoleResponse, UpdatePoleBody, UpdatePoleResponse,
  GetPoleQrResponse, GetPoleOptionsResponse, ChangePoleStatusBody, ChangePoleStatusResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { wards, statuses, serializePole, poleDestination, qrPng } from "../lib/poles";

const router: IRouter = Router();
router.use("/admin/poles", requireAdmin, (req, res, next) => {
  res.set("Cache-Control", "no-store, private");
  if (["POST", "PUT", "DELETE"].includes(req.method)) {
    const origin = req.get("origin");
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    let invalid = req.get("sec-fetch-site") === "cross-site";
    if (origin) {
      try { invalid ||= !hosts.includes(new URL(origin).host); } catch { invalid = true; }
    }
    if (invalid) { res.status(403).json({ error: "Cross-site requests are not allowed." }); return; }
  }
  next();
});

router.get("/admin/poles/options", (_req, res) => {
  res.json(GetPoleOptionsResponse.parse({ wards, zones: [...new Set(wards.map((w) => w.zone))], statuses }));
});

router.get("/admin/poles", async (req, res): Promise<void> => {
  const parsed = ListPolesQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Invalid filters or pagination." }); return; }
  const { search, ward, zone, status, page = 1, pageSize = 10 } = parsed.data;
  if ((ward && !wards.some((w) => w.name === ward)) ||
      (zone && !wards.some((w) => w.zone === zone)) || (status && status !== "Non-Operational" && !statuses.includes(status))) {
    res.status(400).json({ error: "Unknown ward, zone, or status filter." }); return;
  }
  const conditions = [isNull(lightPoles.deletedAt)];
  if (search?.trim()) {
    const term = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(or(ilike(lightPoles.poleCode, term), ilike(lightPoles.street, term))!);
  }
  if (ward) conditions.push(eq(lightPoles.ward, ward));
  if (zone) conditions.push(eq(lightPoles.zone, zone));
  if (status === "Non-Operational") conditions.push(inArray(lightPoles.operationalStatus, ["Inactive", "Under Maintenance"]));
  else if (status) conditions.push(eq(lightPoles.operationalStatus, status));
  const where = and(...conditions);
  const [items, [filtered], grouped] = await Promise.all([
    db.select().from(lightPoles).where(where).orderBy(asc(lightPoles.id)).limit(pageSize).offset((page - 1) * pageSize),
    db.select({ value: count() }).from(lightPoles).where(where),
    db.select({ status: lightPoles.operationalStatus, value: count() }).from(lightPoles)
      .where(isNull(lightPoles.deletedAt)).groupBy(lightPoles.operationalStatus),
  ]);
  const statusCounts = { active: 0, inactive: 0, underMaintenance: 0 };
  for (const row of grouped) {
    if (row.status === "Active") statusCounts.active = row.value;
    if (row.status === "Inactive") statusCounts.inactive = row.value;
    if (row.status === "Under Maintenance") statusCounts.underMaintenance = row.value;
  }
  res.json(ListPolesResponse.parse({
    items: items.map(serializePole), total: filtered!.value,
    totalRegistered: grouped.reduce((sum, row) => sum + row.value, 0), statusCounts, page, pageSize,
  }));
});

function validateInput(body: unknown, update = false) {
  const day = body && typeof body === "object" && "installationDate" in body ? body.installationDate : null;
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day || day > new Date().toISOString().slice(0, 10))
    return { error: "Choose a valid installation date, not in the future." } as const;
  const schema = update ? UpdatePoleBody : CreatePoleBody;
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { error: "Complete all required fields with valid coordinates and status." } as const;
  const data = {
    ...parsed.data, zone: parsed.data.zone.trim(), ward: parsed.data.ward.trim(),
    street: parsed.data.street.trim(), address: parsed.data.address.trim(),
    remarks: parsed.data.remarks?.trim() ?? "", installationDate: day,
  };
  if (!wards.some((w) => w.name === data.ward && w.zone === data.zone))
    return { error: "Select a ward belonging to the selected zone." } as const;
  if (!data.street || !data.address) return { error: "Street and full address are required." } as const;
  return { data } as const;
}

router.post("/admin/poles", async (req, res): Promise<void> => {
  const validated = validateInput(req.body);
  if (!validated.data) { res.status(400).json({ error: validated.error }); return; }
  const [pole] = await db.insert(lightPoles).values(validated.data).returning();
  // Generate and validate the real QR at registration. Image bytes are derived,
  // not stored; its permanent pole association is database-generated.
  await qrPng(poleDestination(req, pole!).url);
  res.status(201).json(CreatePoleResponse.parse(serializePole(pole!)));
});

// This route must precede the dynamic /:code route.
router.get("/admin/poles/qr.zip", async (req, res, next): Promise<void> => {
  const raw = req.query.codes;
  if (typeof raw !== "string") { res.status(400).json({ error: "Select poles to download." }); return; }
  const codes = [...new Set(raw.split(","))];
  if (codes.length < 1 || codes.length > 100 || codes.some((code) => !/^LP-MH-\d{4,}$/.test(code))) {
    res.status(400).json({ error: "Select between 1 and 100 valid poles." }); return;
  }
  const poles = await db.select().from(lightPoles).where(and(inArray(lightPoles.poleCode, codes), isNull(lightPoles.deletedAt)));
  if (poles.length !== codes.length) { res.status(404).json({ error: "A selected pole no longer exists. Refresh and try again." }); return; }
  const images = await Promise.all(poles.map(async (pole) => ({
    name: `${pole.poleCode}.png`, image: await qrPng(poleDestination(req, pole).url),
  })));
  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on("error", (err: Error) => { if (res.headersSent) res.destroy(err); else next(err); });
  res.attachment("Nagarjyot-QR-codes.zip");
  archive.pipe(res);
  for (const image of images) archive.append(image.image, { name: image.name });
  archive.append("Nagarjyot QR codes. Preview URLs are for testing only. Publish the application before printing field stickers.", { name: "README.txt" });
  await archive.finalize();
});

const loadPole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const parsed = GetPoleParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: "Invalid Pole ID." }); return; }
  const [pole] = await db.select().from(lightPoles).where(eq(lightPoles.poleCode, parsed.data.code));
  if (!pole) { res.status(404).json({ error: "Light pole not found." }); return; }
  if (pole.deletedAt) { res.status(410).json({ error: "This light pole has been archived." }); return; }
  res.locals.pole = pole;
  next();
};
router.get("/admin/poles/:code", loadPole, (_req, res) => {
  res.json(GetPoleResponse.parse(serializePole(res.locals.pole)));
});
router.put("/admin/poles/:code", loadPole, async (req, res): Promise<void> => {
  const validated = validateInput(req.body, true);
  if (!validated.data) { res.status(400).json({ error: validated.error }); return; }
  const result = await savePoleChange(res.locals.pole.id, validated.data, req.body.statusChangeReason);
  if (result.error !== undefined) { res.status(result.status).json({ error: result.error }); return; }
  const pole = result.pole;
  res.json(UpdatePoleResponse.parse(serializePole(pole)));
});
router.post("/admin/poles/:code/status", loadPole, async (req, res): Promise<void> => {
  const parsed = ChangePoleStatusBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Select a supported status and provide a reason between 1 and 1000 characters." }); return;
  }
  const result = await savePoleChange(res.locals.pole.id,
    { operationalStatus: parsed.data.operationalStatus }, parsed.data.statusChangeReason, true);
  if (result.error !== undefined) { res.status(result.status).json({ error: result.error }); return; }
  res.json(ChangePoleStatusResponse.parse(serializePole(result.pole)));
});

/** Lock before comparing status: concurrent general edits cannot bypass the reason requirement. */
async function savePoleChange(
  id: number,
  input: Partial<typeof lightPoles.$inferInsert> & { operationalStatus: string },
  rawReason: unknown,
  statusOnly = false,
) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(lightPoles).where(eq(lightPoles.id, id)).for("update");
    if (!current || current.deletedAt) return { status: 410, error: "This light pole has been archived." } as const;
    const changed = input.operationalStatus !== current.operationalStatus;
    if (statusOnly && !changed) return { status: 400, error: "Choose a different operational status." } as const;
    const reason = typeof rawReason === "string" ? rawReason.trim() : "";
    if ((changed && !reason) || (rawReason !== undefined && (typeof rawReason !== "string" || rawReason.length > 1000))) {
      return { status: 400, error: "A status change requires a non-blank reason of at most 1000 characters." } as const;
    }
    // Never trust context fields from the caller; only actual transitions may set them.
    const { statusChangeReason: _reason, statusChangedAt: _time, ...details } = input;
    const now = new Date();
    const [pole] = await tx.update(lightPoles).set({
      ...details, updatedAt: now,
      ...(changed ? { statusChangeReason: reason, statusChangedAt: now } : {}),
    }).where(eq(lightPoles.id, id)).returning();
    return { pole: pole! } as const;
  });
}
router.delete("/admin/poles/:code", loadPole, async (_req, res): Promise<void> => {
  await db.update(lightPoles).set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(lightPoles.id, res.locals.pole.id));
  res.json({ message: "Pole removed from inventory. Its ID and history have been preserved." });
});
router.get("/admin/poles/:code/qr", loadPole, async (req, res): Promise<void> => {
  const pole = res.locals.pole;
  const { url, isPreview } = poleDestination(req, pole);
  const png = await qrPng(url);
  res.json(GetPoleQrResponse.parse({
    poleCode: pole.poleCode, url, isPreview, imageDataUrl: `data:image/png;base64,${png.toString("base64")}`,
  }));
});
router.get("/admin/poles/:code/qr.png", loadPole, async (req, res): Promise<void> => {
  const pole = res.locals.pole;
  res.type("png").attachment(`${pole.poleCode}.png`).send(await qrPng(poleDestination(req, pole).url));
});
export default router;
