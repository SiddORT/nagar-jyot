import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { administrators, db } from "@workspace/db";
import { LoginAdminBody, LoginAdminResponse, GetCurrentAdminResponse, LogoutAdminResponse } from "@workspace/api-zod";
import { clearSession, createSession, requireAdmin } from "../lib/auth";

const router: IRouter = Router();

router.use("/auth", (_req, res, next) => {
  res.set("Cache-Control", "no-store, private");
  res.set("Pragma", "no-cache");
  next();
});

// Block cross-site requests as well as form-based login CSRF.
router.use("/auth", (req, res, next) => {
  if (req.method !== "POST") { next(); return; }
  const origin = req.get("origin");
  const allowedHosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
  let foreignOrigin = false;
  if (origin) {
    try { foreignOrigin = !allowedHosts.includes(new URL(origin).host); }
    catch { foreignOrigin = true; }
  }
  if (req.get("sec-fetch-site") === "cross-site" || foreignOrigin) {
    res.status(403).json({ error: "Cross-site authentication requests are not allowed." }); return;
  }
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many sign-in attempts. Please try again in 15 minutes." },
});

// A valid dummy hash keeps unknown-account password checks timing-equivalent.
const dummyHash = bcrypt.hashSync("not-a-real-account-password", 12);

router.post("/auth/login", loginLimiter, async (req, res): Promise<void> => {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "Please send login details as JSON." }); return;
  }
  const parsed = LoginAdminBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid email and password." }); return;
  }
  const { email, password, rememberMe } = parsed.data;
  if (Buffer.byteLength(password, "utf8") > 72) {
    res.status(400).json({ error: "Password must not exceed 72 bytes." }); return;
  }
  const [admin] = await db.select().from(administrators)
    .where(eq(administrators.email, email.trim().toLowerCase()));
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? dummyHash);
  if (!admin || !valid || admin.role !== "admin") {
    res.status(401).json({ error: "The email or password is incorrect." }); return;
  }
  await createSession(req, res, admin.id, rememberMe);
  res.json(LoginAdminResponse.parse(admin));
});

router.get("/auth/me", requireAdmin, (_req, res) => {
  res.json(GetCurrentAdminResponse.parse(res.locals.admin));
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  await clearSession(req, res);
  res.json(LogoutAdminResponse.parse({ message: "You have been signed out." }));
});

// Any future administrative endpoint inherits server-side role checks.
router.use("/admin", (_req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", Pragma: "no-cache" });
  next();
}, requireAdmin);

export default router;
