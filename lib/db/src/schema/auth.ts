import { pgTable, serial, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const administrators = pgTable("administrators", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").notNull().default("admin"),
  passwordHash: text("password_hash").notNull(),
});

export const adminSessions = pgTable("admin_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  adminId: integer("admin_id").notNull().references(() => administrators.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("admin_sessions_expiry_idx").on(table.expiresAt)]);

export const insertAdministratorSchema = createInsertSchema(administrators).omit({ id: true });
export const insertAdminSessionSchema = createInsertSchema(adminSessions);
export type Administrator = typeof administrators.$inferSelect;
