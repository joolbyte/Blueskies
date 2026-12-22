import { mkdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { installation } from "./schema.ts";

export function openDatabase(dataDir: string) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const client = new Database(join(dataDir, "blueskies.sqlite"));
  try {
    client.pragma("foreign_keys = ON");
    const db = drizzle(client);
    migrate(db, { migrationsFolder: "migrations" });
    const read = db.select().from(installation).prepare();
    return {
      db,
      ready: () => read.get()?.id === 1,
      close: () => client.close(),
    };
  } catch (error) {
    client.close();
    throw error;
  }
}
