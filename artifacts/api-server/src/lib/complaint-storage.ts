import { randomUUID } from "node:crypto";
import { db, complaintAttachments, complaintPhotoStaging } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "./logger";

// Official Replit sidecar signing protocol, kept entirely server-side.
// No signed URL or public object-serving route is exposed to citizens.
async function objectUrl(key: string, method: "PUT" | "DELETE" | "GET") {
  const match = /^\/([^/]+)\/(.+)$/.exec(key);
  if (!match) throw new Error("Private photo storage is not configured");
  const response = await fetch("http://127.0.0.1:1106/object-storage/signed-object-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket_name: match[1], object_name: match[2], method,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("Private photo storage signing failed");
  const { signed_url } = await response.json() as { signed_url: string };
  return signed_url;
}
export interface PhotoStore {
  newKey(): string;
  save(key: string, bytes: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
}
export const photoStore: PhotoStore = {
  newKey() {
    const root = process.env.PRIVATE_OBJECT_DIR;
    if (!root) throw new Error("Private photo storage is not configured");
    return `${root.replace(/\/$/, "")}/complaints/${randomUUID()}`;
  },
  async save(key, bytes, contentType) {
    const response = await fetch(await objectUrl(key, "PUT"), {
      method: "PUT",
      headers: { "Content-Type": contentType, "Cache-Control": "private, no-store" },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error("Private photo storage write failed");
  },
  async remove(key) {
    const response = await fetch(await objectUrl(key, "DELETE"), { method: "DELETE", signal: AbortSignal.timeout(30_000) });
    if (!response.ok && response.status !== 404) throw new Error("Private photo storage deletion failed");
  },
};
/** Only call after an administrator session and complaint/attachment join. */
export async function readComplaintPhoto(key: string): Promise<Buffer> {
  const response = await fetch(await objectUrl(key, "GET"), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("Private photograph could not be read");
  // Metadata is bounded at ingestion; cap the read too, including corrupt objects.
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty photograph response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 5 * 1024 * 1024) throw new Error("Photograph exceeds storage limit");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}
export async function cleanupComplaintPhotos(store: PhotoStore = photoStore) {
  // A durable ledger also handles crashes or failed deletion. Old entries only;
  // active request transactions are bounded to much less than 24 hours.
  const staged = await db.select().from(complaintPhotoStaging).where(sql`${complaintPhotoStaging.createdAt} < now() - interval '24 hours'`).limit(100);
  for (const row of staged) {
    const [attached] = await db.select({ id: complaintAttachments.id }).from(complaintAttachments).where(eq(complaintAttachments.storageKey, row.storageKey));
    try {
      if (!attached) await store.remove(row.storageKey);
      await db.delete(complaintPhotoStaging).where(eq(complaintPhotoStaging.storageKey, row.storageKey));
    } catch { logger.warn("A staged complaint photo could not be cleaned; it will be retried."); }
  }
}
