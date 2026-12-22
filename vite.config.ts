import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { config } from "./apps/server/config.ts";
const { host, port } = config();
const target = host.includes(":") ? `[${host}]` : host;
export default defineConfig({
  root: "apps/web",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: { allow: [".", "../../packages/shared", "../../node_modules"] },
    proxy: { "/api": `http://${target}:${port}` },
  },
  build: { outDir: "../../dist/web", emptyOutDir: true },
});
