import { blob } from "drizzle-orm/sqlite-core";
import type { Profile } from "../../packages/shared/api.ts";
import { sql } from "drizzle-orm";
import { sqliteTable, integer, text, check } from "drizzle-orm/sqlite-core";

export const installation = sqliteTable(
  "installation",
  {
    id: integer("id").primaryKey(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [check("singleton", sql`${table.id} = 1`)],
);
export const owner = sqliteTable(
  "owner",
  {
    id: integer().primaryKey(),
    username: text().notNull(),
    passwordHash: text("password_hash").notNull(),
    profile: text({ mode: "json" }).$type<Profile>().notNull(),
    avatar: blob({ mode: "buffer" }),
    version: integer().notNull().default(1),
  },
  (t) => [check("single_owner", sql`${t.id}=1`)],
);
export const accessCode = sqliteTable("access_code", {
  id: integer().primaryKey(),
  digest: text().notNull(),
  expires: integer().notNull(),
  purpose: text({ enum: ["setup", "recover"] }).notNull(),
});
