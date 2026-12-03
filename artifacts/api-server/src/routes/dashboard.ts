import { Router, type IRouter, type RequestHandler } from "express";
import {
  GetDashboardOperationsQueryParams, GetDashboardOperationsResponse,
  GetDashboardRecentQueryParams, GetDashboardRecentResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { getDashboardOperations, getDashboardRecent } from "../lib/dashboard";

const router: IRouter = Router();
router.use("/admin/dashboard", (_req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", Vary: "Cookie" });
  next();
}, requireAdmin);
const handle = (fn: RequestHandler): RequestHandler => async (req, res, next) => {
  try { await fn(req, res, next); }
  catch {
    req.log.error("Dashboard read failed.");
    res.status(503).json({ error: "Dashboard section is unavailable. Please retry." });
  }
};
router.get("/admin/dashboard/operations", handle(async (req, res) => {
  const parsed = GetDashboardOperationsQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Choose an age threshold from 1 to 365 days." }); return; }
  res.json(GetDashboardOperationsResponse.parse(await getDashboardOperations(parsed.data.longPendingDays)));
}));
router.get("/admin/dashboard/recent", handle(async (req, res) => {
  const parsed = GetDashboardRecentQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Search must be at most 100 characters." }); return; }
  res.json(GetDashboardRecentResponse.parse(await getDashboardRecent(parsed.data.search)));
}));
export default router;
