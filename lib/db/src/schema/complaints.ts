import { sql } from "drizzle-orm";
import { pgTable, serial, text, integer, doublePrecision, timestamp, uuid, index, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { lightPoles } from "./light-poles";
import { administrators } from "./auth";

export const complaints = pgTable("complaints", {
  id: serial("id").primaryKey(),
  serverYear: integer("server_year").notNull().default(sql`extract(year from current_timestamp)::integer`),
  complaintCode: text("complaint_code").notNull().unique().generatedAlwaysAs(sql`'CMP-' || server_year::text || '-' || CASE WHEN length(id::text) < 5 THEN lpad(id::text, 5, '0') ELSE id::text END`),
  poleId: integer("pole_id").notNull().references(() => lightPoles.id),
  category: text("category").notNull(),
  priority: text("priority").notNull(),
  remarks: text("remarks").notNull(),
  citizenName: text("citizen_name").notNull(),
  mobile: text("mobile").notNull(),
  email: text("email"),
  citizenLatitude: doublePrecision("citizen_latitude"),
  citizenLongitude: doublePrecision("citizen_longitude"),
  status: text("status").notNull().default("Open"),
  assignedTeam: text("assigned_team"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: integer("resolved_by").references(() => administrators.id),
  version: integer("version").notNull().default(1),
  idempotencyKey: uuid("idempotency_key").notNull().unique(),
  payloadHash: text("payload_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("complaints_pole_idx").on(t.poleId),
  index("complaints_created_idx").on(t.createdAt),
  index("complaints_status_idx").on(t.status),
  index("complaints_management_date_idx").on(t.createdAt.desc(), t.id.desc()),
  index("complaints_priority_idx").on(t.priority),
  check("complaints_category_valid", sql`${t.category} IN ('Light Not Working','Light Flickering','Dim Light','Pole Damaged','Exposed Wiring','Pole Missing','Other')`),
  check("complaints_priority_valid", sql`${t.priority} IN ('Low','Medium','High','Emergency')`),
  check("complaints_status_valid", sql`${t.status} IN ('Open', 'In Progress', 'Resolved')`),
  check("complaints_management_bounded", sql`${t.version} > 0 AND (${t.assignedTeam} IS NULL OR length(trim(${t.assignedTeam})) BETWEEN 1 AND 120)`),
  check("complaints_resolution_valid", sql`(${t.status} = 'Resolved' AND ${t.resolvedAt} IS NOT NULL AND ${t.resolvedBy} IS NOT NULL) OR (${t.status} <> 'Resolved' AND ${t.resolvedAt} IS NULL AND ${t.resolvedBy} IS NULL)`),
  check("complaints_fields_bounded", sql`length(trim(${t.remarks})) BETWEEN 1 AND 2000 AND length(trim(${t.citizenName})) BETWEEN 1 AND 120 AND (${t.email} IS NULL OR length(${t.email}) BETWEEN 3 AND 254) AND ${t.mobile} ~ '^([0-9]{10}|[+][1-9][0-9]{6,14})$' AND length(${t.payloadHash}) = 64`),
  check("complaints_gps_valid", sql`(${t.citizenLatitude} IS NULL AND ${t.citizenLongitude} IS NULL) OR (${t.citizenLatitude} IS NOT NULL AND ${t.citizenLongitude} IS NOT NULL AND ${t.citizenLatitude} BETWEEN -90 AND 90 AND ${t.citizenLongitude} BETWEEN -180 AND 180)`),
]);
export const insertComplaintSchema = createInsertSchema(complaints).omit({ id: true, createdAt: true, updatedAt: true });
export type Complaint = typeof complaints.$inferSelect;
