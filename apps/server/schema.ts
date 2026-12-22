import type { MemoryState } from "../../packages/shared/memory.ts";
import type { states } from "../../packages/shared/chat.ts";
import type { Character } from "../../packages/shared/buddies.ts";
import type { Profile } from "../../packages/shared/api.ts";
import { sql } from "drizzle-orm";
import {
  sqliteTable,
  integer,
  text,
  check,
  blob,
  primaryKey,
  index,
} from "drizzle-orm/sqlite-core";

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

export const groups = sqliteTable("contact_group", {
  id: text().primaryKey(),
  name: text().notNull().unique(),
});
export const buddies = sqliteTable("buddy", {
  id: text().primaryKey(),
  groupId: text("group_id").references(() => groups.id, {
    onDelete: "set null",
  }),
  character: text({ mode: "json" }).$type<Character>().notNull(),
  unresolved: text({ mode: "json" }).$type<string[]>().notNull(),
  avatar: blob({ mode: "buffer" }),
});
export const connections = sqliteTable(
  "connection",
  {
    source: text()
      .notNull()
      .references(() => buddies.id, { onDelete: "cascade" }),
    target: text()
      .notNull()
      .references(() => buddies.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.source, t.target] }),
    check("different_buddies", sql`${t.source}<>${t.target}`),
  ],
);

export const ollama = sqliteTable("ollama", {
  id: integer().primaryKey(),
  url: text().notNull(),
  model: text().notNull(),
});
export const turns = sqliteTable(
  "reply_turn",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    buddyId: text("buddy_id")
      .notNull()
      .references(() => buddies.id, { onDelete: "cascade" }),
    key: text().notNull().unique(),
    state: text().$type<(typeof states)[number]>().notNull(),
    remaining: text({ mode: "json" }).$type<string[]>().notNull(),
    wpm: integer().notNull(),
    deadline: integer(),
    error: text(),
  },
  (t) => [index("turn_queue").on(t.buddyId, t.state, t.id)],
);
export const messages = sqliteTable(
  "message",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    turnId: integer("turn_id")
      .notNull()
      .references(() => turns.id, { onDelete: "cascade" }),
    buddyId: text("buddy_id")
      .notNull()
      .references(() => buddies.id, { onDelete: "cascade" }),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    text: text().notNull(),
    at: integer().notNull(),
    unread: integer({ mode: "boolean" }).notNull(),
  },
  (t) => [
    index("history").on(t.buddyId, t.id),
    index("turn_messages").on(t.turnId),
  ],
);

export const memory = sqliteTable("character_memory", {
  buddyId: text("buddy_id")
    .primaryKey()
    .references(() => buddies.id, { onDelete: "cascade" }),
  state: text({ mode: "json" }).$type<MemoryState>().notNull(),
});
export const episodes = sqliteTable(
  "memory_episode",
  {
    turnId: integer("turn_id")
      .primaryKey()
      .references(() => turns.id, { onDelete: "cascade" }),
    buddyId: text("buddy_id")
      .notNull()
      .references(() => buddies.id, { onDelete: "cascade" }),
    summary: text().notNull(),
  },
  (t) => [index("memory_episode_history").on(t.buddyId, t.turnId)],
);
