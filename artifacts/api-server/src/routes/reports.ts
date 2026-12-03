import { Router, type IRouter, type RequestHandler } from "express";
import { CreateReportPreviewBody, CreateReportPreviewResponse, GetReportPageQueryParams, GetReportPageResponse,
  DownloadReportQueryParams, GetReportOptionsResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { requireAdmin } from "../lib/auth";
import { captureReport, pageTable, ReportError } from "../lib/reports";
import { readReport, storeReport } from "../lib/report-captures";
import { reportCsv, reportHtml, reportPdf, reportXlsx } from "../lib/report-exports";
import { categories, priorities, statuses, operationalStatuses } from "../lib/gis-analytics";
import { rateLimit } from "express-rate-limit";

const router: IRouter = Router();
router.use("/admin/reports", (_req,res,next) => {
  res.set({ "Cache-Control":"private, no-store", Pragma:"no-cache", Vary:"Cookie" }); next();
}, requireAdmin);
const handle = (fn: RequestHandler): RequestHandler => async (req,res,next) => {
  try { await fn(req,res,next); }
  catch (error) {
    if (error instanceof ReportError || error instanceof RangeError) {
      res.status(error instanceof ReportError ? error.status : 400).json({error:error.message}); return;
    }
    req.log.error("Reporting request failed."); // Never log datasets, SQL errors or user filter values.
    res.status(503).json({error:"Reporting is temporarily unavailable. Retry or narrow the selection."});
  }
};
router.get("/admin/reports/options",handle(async (_req,res) => {
  const {rows:locations} = await pool.query("SELECT DISTINCT zone,ward,street FROM light_poles ORDER BY zone,ward,street");
  res.json(GetReportOptionsResponse.parse({locations,categories,priorities,statuses,operationalStatuses}));
}));
router.post("/admin/reports/preview", rateLimit({ windowMs:60000,limit:12,standardHeaders:"draft-8",legacyHeaders:false,
  message:{error:"Too many report generations. Retry in a minute."} }),handle(async (req,res) => {
  const parsed = CreateReportPreviewBody.strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({error:"Choose valid report filters."}); return; }
  const capture = storeReport(req.cookies.lighttrack_session,await captureReport(parsed.data));
  res.json(CreateReportPreviewResponse.parse(capture.view));
}));
router.get("/admin/reports/page",handle(async (req,res) => {
  const parsed = GetReportPageQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({error:"Choose valid report pagination, section and sort."}); return; }
  const p = parsed.data;
  const capture = readReport(req.cookies.lighttrack_session,p.captureId);
  res.json(GetReportPageResponse.parse(pageTable(capture.tables[p.section],p.page??1,p.size??25,p.sort??0,p.direction??"asc")));
}));
router.get("/admin/reports/download",handle(async (req,res) => {
  const parsed = DownloadReportQueryParams.strict().safeParse(req.query);
  if (!parsed.success) { res.status(400).json({error:"Choose a valid report and download format."}); return; }
  const p = parsed.data, capture = readReport(req.cookies.lighttrack_session,p.captureId);
  res.set("Referrer-Policy","no-referrer");
  if (p.format === "html") {
    res.set("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'");
    res.type("html").send(reportHtml(capture,p.section)); return;
  }
  res.attachment(`nagarjyot-${p.section}-${capture.view.from}-${capture.view.to}.${p.format}`);
  if (p.format === "csv") res.type("text/csv; charset=utf-8").send(reportCsv(capture,p.section));
  else if (p.format === "xlsx") res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(await reportXlsx(capture,p.section));
  else res.type("application/pdf").send(await reportPdf(capture,p.section));
}));
export default router;
