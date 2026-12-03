import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, asc, eq, isNull } from "drizzle-orm";
import rateLimit from "express-rate-limit";
import { db, lightPoles } from "@workspace/db";
import { GetPublicPoleParams, GetPublicPoleResponse, ListPublicPolesResponse, GetPublicPoleQrResponse } from "@workspace/api-zod";
import { poleDestination, qrPng } from "../lib/poles";

const router: IRouter = Router();
router.use("/poles", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Public responses are explicitly allowlisted by the generated response schema.
// Internal IDs, remarks, seed keys, auth data, and history are never exposed.
router.get("/poles", async (_req, res): Promise<void> => {
  const poles = await db.select().from(lightPoles)
    .where(and(isNull(lightPoles.deletedAt), eq(lightPoles.operationalStatus, "Active")))
    .orderBy(asc(lightPoles.id));
  res.json(ListPublicPolesResponse.parse(poles));
});

const loadPublicPole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const parsed = GetPublicPoleParams.safeParse(req.params);
  if (!parsed.success) { res.status(404).json({ error: "Light pole not found." }); return; }
  const [pole] = await db.select().from(lightPoles).where(eq(lightPoles.poleCode, parsed.data.code));
  if (!pole) { res.status(404).json({ error: "Light pole not found." }); return; }
  if (pole.deletedAt) { res.status(410).json({ error: "This light pole has been archived." }); return; }
  res.locals.publicPole = pole;
  next();
};

const qrLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many QR requests. Please wait a moment and try again." },
});

router.get("/poles/:code/qr", qrLimiter, loadPublicPole, async (req, res): Promise<void> => {
  const pole = res.locals.publicPole;
  const { url, isPreview } = poleDestination(req, pole);
  const image = await qrPng(url);
  res.json(GetPublicPoleQrResponse.parse({
    poleCode: pole.poleCode, url, isPreview,
    imageDataUrl: `data:image/png;base64,${image.toString("base64")}`,
  }));
});
router.get("/poles/:code/qr.png", qrLimiter, loadPublicPole, async (req, res): Promise<void> => {
  const pole = res.locals.publicPole;
  res.type("png").attachment(`${pole.poleCode}.png`).send(await qrPng(poleDestination(req, pole).url));
});
router.get("/poles/:code", loadPublicPole, (_req, res) => {
  res.json(GetPublicPoleResponse.parse(res.locals.publicPole));
});

export default router;
