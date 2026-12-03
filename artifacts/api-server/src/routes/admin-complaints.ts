import { Router, type IRouter, type RequestHandler } from "express";
import { z } from "zod/v4";
import { and, or, eq, ilike, asc, desc, gte, lt, count, sql } from "drizzle-orm";
import { db, complaints, complaintAttachments, complaintHistory, lightPoles } from "@workspace/db";
import {
  GetAdminComplaintOptionsResponse, GetAdminComplaintSummaryResponse, ListAdminComplaintsQueryParams,
  ListAdminComplaintsResponse, GetAdminComplaintParams, GetAdminComplaintHistoryResponse,
  GetAdminComplaintPhotoParams,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { ComplaintError } from "../lib/complaint-validation";
import { complaintDetail, complaintRowSelection, complaintStatuses, maintenanceTeams, updateComplaint } from "../lib/admin-complaints";
import { readComplaintPhoto } from "../lib/complaint-storage";

const router: IRouter = Router();
router.use("/admin/complaints", (_req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", Vary: "Cookie" }); next();
}, requireAdmin, (req, res, next) => {
  if (req.method === "PATCH") {
    const origin = req.get("origin");
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    let invalid = req.get("sec-fetch-site") === "cross-site";
    try { if (origin) invalid ||= !hosts.includes(new URL(origin).host); } catch { invalid = true; }
    if (invalid) { res.status(403).json({ error: "Cross-site requests are not allowed." }); return; }
    if (!req.is("application/json")) { res.status(415).json({ error: "Send changes as JSON." }); return; }
  }
  next();
});
// Keep errors generic and never log SQL, contact details or storage credentials.
const handle = (fn: RequestHandler): RequestHandler => async (req, res, next) => {
  try { await fn(req, res, next); }
  catch (err) {
    if (err instanceof ComplaintError) { res.status(err.status).json({ error: err.message }); return; }
    req.log.error("Administrator complaint operation failed.");
    res.status(503).json({ error: "Complaint service is unavailable. Please retry." });
  }
};
router.get("/admin/complaints/options", handle(async (_req, res) => {
  const locations = await db.selectDistinct({ name: lightPoles.ward, zone: lightPoles.zone }).from(lightPoles)
    .orderBy(asc(lightPoles.zone), asc(lightPoles.ward));
  res.json(GetAdminComplaintOptionsResponse.parse({
    zones: [...new Set(locations.map(p => p.zone))], wards: locations,
    categories: ListAdminComplaintsQueryParams.shape.category.unwrap().options,
    priorities: ListAdminComplaintsQueryParams.shape.priority.unwrap().options, statuses: complaintStatuses, teams: maintenanceTeams,
  }));
}));
router.get("/admin/complaints/summary", handle(async (_req, res) => {
  // One repeatable snapshot keeps counters and recent rows mutually consistent.
  const result = await db.transaction(async tx => {
    const [totals] = await tx.select({
      total: count(), open: sql<number>`count(*) filter (where ${complaints.status} = 'Open')::int`,
      inProgress: sql<number>`count(*) filter (where ${complaints.status} = 'In Progress')::int`,
      resolved: sql<number>`count(*) filter (where ${complaints.status} = 'Resolved')::int`,
      emergency: sql<number>`count(*) filter (where ${complaints.priority} = 'Emergency')::int`,
    }).from(complaints);
    const recent = await tx.select(complaintRowSelection).from(complaints)
      .innerJoin(lightPoles, eq(complaints.poleId, lightPoles.id))
      .orderBy(desc(complaints.createdAt), desc(complaints.id)).limit(5);
    return { ...totals, recent, scope: "Citywide · all time · independent of list filters" };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(GetAdminComplaintSummaryResponse.parse(result));
}));
router.get("/admin/complaints", handle(async (req, res) => {
  // URL values arrive as strings; Orval's useDates schema expects Date objects.
  const parsed = ListAdminComplaintsQueryParams.extend({
    pendingBefore: z.iso.datetime({ offset: true }).transform(value => new Date(value)).optional(),
  }).strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Invalid filters or pagination." }); return; }
  const p = parsed.data;
  for (const day of [p.from, p.to]) {
    if (day && (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)) {
      res.status(400).json({ error: "Choose valid UTC calendar dates." }); return;
    }
  }
  if (p.from && p.to && p.from > p.to) { res.status(400).json({ error: "Start date must not follow end date." }); return; }
  const term = p.search?.trim() ? `%${p.search.trim().replace(/[\\%_]/g, "\\$&")}%` : undefined;
  const where = and(
    term ? or(ilike(complaints.complaintCode, term), ilike(lightPoles.poleCode, term), ilike(lightPoles.street, term)) : undefined,
    p.zone ? eq(lightPoles.zone, p.zone) : undefined, p.ward ? eq(lightPoles.ward, p.ward) : undefined,
    p.category ? eq(complaints.category, p.category) : undefined, p.priority ? eq(complaints.priority, p.priority) : undefined,
    p.status ? eq(complaints.status, p.status) : undefined,
    p.statusGroup === "unresolved" ? sql`${complaints.status} <> 'Resolved'` : undefined,
    p.pendingBefore ? lt(complaints.createdAt, new Date(p.pendingBefore)) : undefined,
    p.from ? gte(complaints.createdAt, new Date(`${p.from}T00:00:00Z`)) : undefined,
    p.to ? lt(complaints.createdAt, new Date(Date.parse(`${p.to}T00:00:00Z`) + 86_400_000)) : undefined,
  );
  const rank = sql`CASE ${complaints.priority} WHEN 'Low' THEN 1 WHEN 'Medium' THEN 2 WHEN 'High' THEN 3 WHEN 'Emergency' THEN 4 END`;
  const order = p.sort === "oldest" ? [asc(complaints.createdAt), asc(complaints.id)]
    : p.sort.startsWith("priority") ? [p.sort === "priority_desc" ? desc(rank) : asc(rank), desc(complaints.createdAt), desc(complaints.id)]
      : [desc(complaints.createdAt), desc(complaints.id)];
  const result = await db.transaction(async tx => {
    const [total] = await tx.select({ value: count() }).from(complaints)
      .innerJoin(lightPoles, eq(complaints.poleId, lightPoles.id)).where(where);
    const items = await tx.select(complaintRowSelection).from(complaints)
      .innerJoin(lightPoles, eq(complaints.poleId, lightPoles.id)).where(where)
      .orderBy(...order).limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    return { items, total: total.value, page: p.page, pageSize: p.pageSize };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  res.json(ListAdminComplaintsResponse.parse(result));
}));
const validReference: RequestHandler = (req, res, next) => {
  if (!GetAdminComplaintParams.safeParse(req.params).success) { res.status(400).json({ error: "Invalid complaint reference." }); return; }
  next();
};
router.get("/admin/complaints/:reference", validReference, handle(async (req, res) => {
  res.json(await complaintDetail(String(req.params.reference)));
}));
router.get("/admin/complaints/:reference/history", validReference, handle(async (req, res) => {
  const [c] = await db.select({ id: complaints.id }).from(complaints).where(eq(complaints.complaintCode, String(req.params.reference)));
  if (!c) { res.status(404).json({ error: "Complaint not found." }); return; }
  const history = await db.select().from(complaintHistory).where(eq(complaintHistory.complaintId, c.id))
    .orderBy(asc(complaintHistory.createdAt), asc(complaintHistory.id));
  res.json(GetAdminComplaintHistoryResponse.parse(history));
}));
router.patch("/admin/complaints/:reference", validReference, handle(async (req, res) => {
  res.json(await updateComplaint(String(req.params.reference), req.body, res.locals.admin));
}));
router.get("/admin/complaints/:reference/attachments/:attachmentId", handle(async (req, res) => {
  const parsed = GetAdminComplaintPhotoParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: "Invalid photograph reference." }); return; }
  const [photo] = await db.select({ key: complaintAttachments.storageKey, contentType: complaintAttachments.contentType })
    .from(complaintAttachments).innerJoin(complaints, eq(complaintAttachments.complaintId, complaints.id))
    .where(and(eq(complaints.complaintCode, parsed.data.reference), eq(complaintAttachments.id, parsed.data.attachmentId)));
  if (!photo) { res.status(404).json({ error: "Photograph not found for this complaint." }); return; }
  const bytes = await readComplaintPhoto(photo.key);
  res.set({ "Content-Type": photo.contentType, "Content-Disposition": "inline", "Cross-Origin-Resource-Policy": "same-origin" }).send(bytes);
}));
export default router;
