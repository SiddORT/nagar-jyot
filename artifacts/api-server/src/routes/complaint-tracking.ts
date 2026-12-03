import express, { Router, type IRouter, type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { createHash } from "node:crypto";
import { LookupComplaintBody } from "@workspace/api-zod";
import { normalizeMobile, validMobile } from "../lib/mobile";
import { readTrackedComplaint } from "../lib/complaint-tracking";

export const NO_MATCH = "No matching complaint found. Check the reference and registered mobile number.";
const limited = { error: "Too many lookup attempts. Please wait 15 minutes and try again." };

// Mounted before the general JSON parser, so even decoding errors get no-store,
// rate controls, credential-safe errors and the smaller tracking-only body cap.
export function createTrackingRouter(): IRouter {
  const router: IRouter = Router();
  router.use((_req, res, next) => {
    res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache", "X-Content-Type-Options": "nosniff" });
    next();
  });
  router.use(rateLimit({
    windowMs: 15 * 60_000, limit: 60, standardHeaders: "draft-8",
    legacyHeaders: false, message: limited,
  }));
  router.use((req, res, next) => {
    if (req.method !== "POST") {
      res.set("Allow", "POST").status(405).json({ error: "Use POST with complaint reference and registered mobile." }); return;
    }
    if (req.path !== "/" || Object.keys(req.query).length) {
      res.status(400).json({ error: "Send lookup details only in the JSON request body." }); return;
    }
    if (!req.is("application/json")) {
      res.status(415).json({ error: "Send lookup details as JSON." }); return;
    }
    next();
  });
  router.use(express.json({ limit: "1kb", strict: true }));
  router.use((req, res, next) => {
    // Bound raw values before normalization, including whitespace-only padding.
    if (!req.body || typeof req.body.reference !== "string" || req.body.reference.length > 40 ||
        typeof req.body.mobile !== "string" || req.body.mobile.length > 40) {
      res.status(400).json({ error: "Enter a valid complaint reference and full registered mobile number." }); return;
    }
    const raw = LookupComplaintBody.strict().safeParse({ ...req.body, reference: req.body.reference.trim() });
    if (!raw.success || !validMobile(normalizeMobile(raw.data.mobile))) {
      res.status(400).json({ error: "Enter a valid complaint reference and full registered mobile number." }); return;
    }
    res.locals.lookup = { reference: raw.data.reference, mobile: normalizeMobile(raw.data.mobile) };
    next();
  });
  // Across IPs: changing mobile or IP cannot bypass the reference budget.
  // Only validated, bounded references become keys; never store phone numbers.
  router.use(rateLimit({
    windowMs: 15 * 60_000, limit: 10, standardHeaders: "draft-8",
    legacyHeaders: false, message: limited,
    keyGenerator: (_req, res) => createHash("sha256").update(res.locals.lookup.reference).digest("hex"),
  }));
  router.post("/", async (req, res): Promise<void> => {
    try {
      const { reference, mobile } = res.locals.lookup as { reference: string; mobile: string };
      const match = await readTrackedComplaint({ reference, mobile });
      if (!match) { res.status(404).json({ error: NO_MATCH }); return; }
      res.json(match);
    } catch {
      // SQL/validation errors may embed private values: log no error object.
      req.log.error("Complaint lookup temporarily unavailable.");
      res.status(503).json({ error: "Lookup is temporarily unavailable. Please try again." });
    }
  });
  const decodingError: ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(err.status === 413 ? 413 : 400).json({ error: "Invalid lookup request." });
  };
  router.use(decodingError);
  return router;
}

export default createTrackingRouter();
