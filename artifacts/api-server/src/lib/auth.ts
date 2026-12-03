import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { and, eq, gt, lt } from "drizzle-orm";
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

export async function seedAdministrator(): Promise<void> {
  const [existing] = await db.select({ id: administrators.id }).from(administrators)
    .where(eq(administrators.email, "admin@lighttrack.demo"));
  if (existing) return;
  // Intentionally public demo account specified by the product brief.
  // No plaintext password is stored in the database or sent to the client.
  const passwordHash = await bcrypt.hash("Admin@123", 12);
  await db.insert(administrators).values({
    email: "admin@lighttrack.demo",
    name: "Administrator",
    role: "admin",
    passwordHash,
  }).onConflictDoNothing();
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
