import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, timestamp, index, check, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { complaints } from "./complaints";
import { administrators } from "./auth";

export const complaintHistory = pgTable("complaint_history", {
  id: serial("id").primaryKey(),
  complaintId: integer("complaint_id").notNull().references(() => complaints.id),
  type: text("type").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  remarks: text("remarks"),
  actorType: text("actor_type").notNull(),
  actorId: integer("actor_id").references(() => administrators.id),
  actorName: text("actor_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("complaint_history_chronological_idx").on(t.complaintId, t.createdAt, t.id),
  uniqueIndex("complaint_history_submission_idx").on(t.complaintId).where(sql`${t.type} = 'submission'`),
  check("complaint_history_type_valid", sql`${t.type} IN ('submission','status','priority','assignment')`),
  check("complaint_history_actor_valid", sql`(${t.actorType} = 'administrator' AND ${t.actorId} IS NOT NULL) OR (${t.actorType} IN ('citizen','system') AND ${t.actorId} IS NULL)`),
  check("complaint_history_bounded", sql`length(trim(${t.actorName})) BETWEEN 1 AND 254 AND (${t.remarks} IS NULL OR length(trim(${t.remarks})) BETWEEN 1 AND 2000) AND (${t.oldValue} IS NULL OR length(${t.oldValue}) <= 120) AND (${t.newValue} IS NULL OR length(${t.newValue}) <= 120)`),
]);
export const insertComplaintHistorySchema = createInsertSchema(complaintHistory).omit({ id: true });
export type ComplaintHistory = typeof complaintHistory.$inferSelect;
