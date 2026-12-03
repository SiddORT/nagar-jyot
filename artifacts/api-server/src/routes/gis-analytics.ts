import { Router, type IRouter, type RequestHandler } from "express";
import {
  GetGisQueryParams, GetGisResponse, GetGisOptionsResponse,
  GetWardAnalyticsQueryParams, GetWardAnalyticsResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { getGis, getGisOptions, getWardAnalytics } from "../lib/gis-analytics";

const router: IRouter = Router();
router.use(["/admin/gis", "/admin/analytics"], (_req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", Vary: "Cookie" }); next();
}, requireAdmin);
const handle = (fn: RequestHandler): RequestHandler => async (req, res, next) => {
  try { await fn(req, res, next); }
  catch (error) {
    if (error instanceof RangeError) { res.status(400).json({ error: error.message }); return; }
    req.log.error("GIS or analytics read failed.");
    res.status(503).json({ error: "Map and analytics service is unavailable. Please retry." });
  }
};
router.get("/admin/gis/options", handle(async (_req, res) => {
  res.json(GetGisOptionsResponse.parse(await getGisOptions()));
}));
router.get("/admin/gis", handle(async (req, res) => {
  const parsed = GetGisQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Choose valid map filters." }); return; }
  res.json(GetGisResponse.parse(await getGis(parsed.data)));
}));
router.get("/admin/analytics", handle(async (req, res) => {
  const parsed = GetWardAnalyticsQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Choose a valid date window and time grouping." }); return; }
  res.json(GetWardAnalyticsResponse.parse(await getWardAnalytics(parsed.data)));
}));
export default router;
