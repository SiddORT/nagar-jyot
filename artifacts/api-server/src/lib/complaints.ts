import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, complaints, complaintAttachments, complaintPhotoStaging, complaintHistory, lightPoles } from "@workspace/db";
import { SubmitComplaintResponse } from "@workspace/api-zod";
import { ComplaintError, type ComplaintValues, type ValidPhoto } from "./complaint-validation";
import { photoStore, type PhotoStore } from "./complaint-storage";
import { logger } from "./logger";

export const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
function confirmation(c: typeof complaints.$inferSelect, poleCode: string) {
  // Registration is an immutable receipt, not a tracking response.
  return SubmitComplaintResponse.parse({ reference:c.complaintCode,poleCode,category:c.category,priority:c.priority,createdAt:c.createdAt,status:"Open" });
}
export async function registerComplaint(values: ComplaintValues, key: string, photo?: ValidPhoto, store: PhotoStore = photoStore) {
  const payloadHash = hash(JSON.stringify([values, photo?.originalHash ?? null]));
  let storageKey: string | undefined;
  if (photo) {
    try { storageKey = store.newKey(); }
    catch { throw new ComplaintError(503, "Photo storage is unavailable. Your complaint was not saved. Retry or remove the photo."); }
    await db.insert(complaintPhotoStaging).values({ storageKey });
  }
  let safeToRemove = false;
  let commitMayHaveRun = false;
  try {
    const result = await db.transaction(async tx => {
      await tx.execute(sql`SET LOCAL statement_timeout = '60s'`);
      await tx.execute(sql`SET LOCAL idle_in_transaction_session_timeout = '60s'`);
      // Serialize by UUID across processes. Unique DB constraint is a second
      // defense. An uncertain COMMIT is recovered by retrying the same UUID.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
      const [existing] = await tx.select().from(complaints).where(eq(complaints.idempotencyKey, key));
      if (existing) {
        if (existing.payloadHash !== payloadHash) throw new ComplaintError(409, "This submission key was already used with different details. Retry the original submission.");
        const [pole] = await tx.select().from(lightPoles).where(eq(lightPoles.id, existing.poleId));
        safeToRemove = true; // this attempt has not uploaded anything
        // The original normalized submission is still available in `values`,
        // verified above against the immutable payload hash.
        return confirmation({ ...existing, priority: values.priority }, pole.poleCode);
      }
      // FOR SHARE blocks concurrent archival/status changes until commit.
      const [pole] = await tx.select().from(lightPoles).where(eq(lightPoles.poleCode, values.poleCode)).for("share");
      if (!pole) throw new ComplaintError(404, "Light pole not found. Use its printed pole code.");
      if (pole.deletedAt || pole.operationalStatus !== "Active") throw new ComplaintError(409, "This pole is no longer eligible. Only Active, non-archived poles accept complaints.");
      if (photo && storageKey) {
        try { await store.save(storageKey, photo.bytes, photo.contentType); }
        catch { throw new ComplaintError(503, "Photo storage is unavailable. No complaint was saved. Retry this submission."); }
      }
      const { poleCode: _code, ...fields } = values;
      const [created] = await tx.insert(complaints).values({ ...fields,poleId:pole.id,idempotencyKey:key,payloadHash }).returning();
      await tx.insert(complaintHistory).values({
        complaintId: created.id, type: "submission", newValue: "Open",
        actorType: "citizen", actorName: "Citizen", createdAt: created.createdAt,
      });
      if (photo && storageKey) await tx.insert(complaintAttachments).values({
        complaintId:created.id,storageKey,contentType:photo.contentType,byteSize:photo.bytes.length,width:photo.width,height:photo.height,
      });
      commitMayHaveRun = true;
      return confirmation(created, pole.poleCode);
    });
    if (storageKey) {
      try {
        if (safeToRemove) await store.remove(storageKey);
        await db.delete(complaintPhotoStaging).where(eq(complaintPhotoStaging.storageKey, storageKey));
      } catch { logger.warn("Complaint photo cleanup remains queued."); }
    }
    return result;
  } catch (err) {
    if (storageKey && !commitMayHaveRun) {
      // Before COMMIT, Drizzle has rolled the transaction back. If COMMIT may
      // have run, retain the ledger for delayed reconciliation instead.
      try {
        const [attached] = await db.select().from(complaintAttachments).where(eq(complaintAttachments.storageKey, storageKey));
        if (!attached) await store.remove(storageKey);
        await db.delete(complaintPhotoStaging).where(eq(complaintPhotoStaging.storageKey, storageKey));
      } catch { logger.warn("Complaint photo cleanup remains queued after an uncertain result."); }
    }
    throw err;
  }
}
