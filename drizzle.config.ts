import { defineConfig } from "drizzle-kit";
export default defineConfig({
  dialect: "sqlite",
  schema: "./apps/server/schema.ts",
  out: "./migrations",
});
