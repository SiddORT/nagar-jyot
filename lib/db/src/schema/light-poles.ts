import { sql } from "drizzle-orm";
import { pgTable, serial, text, doublePrecision, date, timestamp, boolean, index, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Generated columns derive from a sequence-backed primary key. They cannot be
// changed by edits, cannot race, and do not reuse IDs after deletion.
const codeSql = sql`'LP-MH-' || CASE WHEN length(id::text) < 4 THEN lpad(id::text, 4, '0') ELSE id::text END`;
export const lightPoles = pgTable("light_poles", {
  id: serial("id").primaryKey(),
  poleCode: text("pole_code").notNull().unique().generatedAlwaysAs(codeSql),
  zone: text("zone").notNull(),
  ward: text("ward").notNull(),
  street: text("street").notNull(),
  address: text("address").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  installationDate: date("installation_date", { mode: "string" }).notNull(),
  operationalStatus: text("operational_status").notNull(),
  statusChangeReason: text("status_change_reason"),
  statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  remarks: text("remarks").notNull().default(""),
  qrUrl: text("qr_url").notNull().unique().generatedAlwaysAs(sql`'/pole/' || (${codeSql})`),
  isDemo: boolean("is_demo").notNull().default(false),
  demoKey: text("demo_key").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [
  index("poles_ward_idx").on(t.ward),
  index("poles_zone_idx").on(t.zone),
  index("poles_status_idx").on(t.operationalStatus),
  index("poles_street_idx").on(t.street),
  check("poles_latitude_valid", sql`${t.latitude} >= -90 AND ${t.latitude} <= 90`),
  check("poles_longitude_valid", sql`${t.longitude} >= -180 AND ${t.longitude} <= 180`),
  check("poles_status_valid", sql`${t.operationalStatus} IN ('Active', 'Inactive', 'Under Maintenance')`),
]);
export const insertLightPoleSchema = createInsertSchema(lightPoles).omit({
  id: true, createdAt: true, updatedAt: true, deletedAt: true,
});
export type LightPole = typeof lightPoles.$inferSelect;
