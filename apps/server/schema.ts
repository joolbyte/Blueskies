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
