import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db, administrators, adminSessions } from "@workspace/db";
import type { Request, Response, NextFunction, CookieOptions } from "express";
import { clearReports } from "./report-captures";

const cookieName = "lighttrack_session";
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api",
};
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function seedAdministrator(database: typeof db = db): Promise<void> {
  const legacyEmail = "admin@lighttrack.demo";
  const email = "admin@nagarjyot.demo";
  await database.transaction(async (tx) => {
    // Serialize initialization, including when neither account exists yet.
    await tx.execute(sql`LOCK TABLE ${administrators} IN SHARE ROW EXCLUSIVE MODE`);
    const accounts = await tx.select({ id: administrators.id, email: administrators.email })
      .from(administrators).where(inArray(administrators.email, [legacyEmail, email]));
    const legacy = accounts.find((account) => account.email === legacyEmail);
    const target = accounts.find((account) => account.email === email);
    if (legacy && target) {
      throw new Error("Demo administrator email migration blocked: both legacy and target accounts exist. Resolve the conflict explicitly; neither account has been changed.");
    }
    if (legacy) {
      // Only the login address changes: identity, password and all FKs stay intact.
      await tx.update(administrators).set({ email }).where(eq(administrators.id, legacy.id));
      return;
    }
    if (target) return;
    // Intentionally public demo account specified by the product brief.
    // No plaintext password is stored in the database or sent to the client.
    const passwordHash = await bcrypt.hash("Admin@123", 12);
    await tx.insert(administrators).values({
      email, name: "Administrator", role: "admin", passwordHash,
    });
  });
}

export async function clearSession(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[cookieName];
  if (typeof token === "string") {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, digest(token)));
    clearReports(token);
  }
  res.clearCookie(cookieName, cookieOptions);
}

export async function createSession(req: Request, res: Response, adminId: number, rememberMe: boolean): Promise<void> {
  await clearSession(req, res);
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
  const token = randomBytes(32).toString("hex");
  const lifetime = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  await db.insert(adminSessions).values({
    tokenHash: digest(token), adminId, expiresAt: new Date(Date.now() + lifetime),
  });
  res.cookie(cookieName, token, { ...cookieOptions, ...(rememberMe ? { maxAge: lifetime } : {}) });
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.[cookieName];
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    res.status(401).json({ error: "Please sign in to continue." }); return;
  }
  const [result] = await db.select({
    id: administrators.id, name: administrators.name, email: administrators.email, role: administrators.role,
  }).from(adminSessions).innerJoin(administrators, eq(adminSessions.adminId, administrators.id))
    .where(and(eq(adminSessions.tokenHash, digest(token)), gt(adminSessions.expiresAt, new Date())));
  if (!result) {
    res.clearCookie(cookieName, cookieOptions);
    res.status(401).json({ error: "Your session has expired. Please sign in again." }); return;
  }
  if (result.role !== "admin") {
    res.status(403).json({ error: "Administrator access is required." }); return;
  }
  res.locals.admin = result;
  next();
}
