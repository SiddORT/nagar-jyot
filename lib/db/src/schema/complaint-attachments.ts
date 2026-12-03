import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, timestamp, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { complaints } from "./complaints";

export const complaintAttachments = pgTable("complaint_attachments", {
  id: serial("id").primaryKey(),
  complaintId: integer("complaint_id").notNull().unique().references(() => complaints.id),
  storageKey: text("storage_key").notNull().unique(),
  contentType: text("content_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("complaint_attachment_type_valid", sql`${t.contentType} IN ('image/jpeg','image/png','image/webp')`),
  check("complaint_attachment_size_valid", sql`${t.byteSize} BETWEEN 1 AND 5242880 AND ${t.width} > 0 AND ${t.height} > 0`),
]);
export const insertComplaintAttachmentSchema = createInsertSchema(complaintAttachments).omit({ id: true, createdAt: true });
export type ComplaintAttachment = typeof complaintAttachments.$inferSelect;

// Durable cleanup ledger: a process crash between upload and commit must not
// leave an untracked object. Only the server can access these keys.
export const complaintPhotoStaging = pgTable("complaint_photo_staging", {
  storageKey: text("storage_key").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
