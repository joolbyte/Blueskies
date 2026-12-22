import { createApp } from "./app.ts";
import { config } from "./config.ts";

async function start() {
  const { host, port, dataDir, secure } = config();
  const app = createApp(dataDir, {
    secure,
    serveWeb: !process.argv.includes("--dev"),
  });
  try {
    await app.listen({ host, port });
  } catch (error) {
    await app.close();
    throw error;
  }
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, async () => {
      await app.close();
    });
  }
}
start().catch((error) => {
  const code =
    error instanceof Error && "code" in error ? error.code : "STARTUP_ERROR";
  const message =
    error instanceof Error && error.message.startsWith("Invalid configuration")
      ? error.message
      : "Check the listen address, port, data directory, migrations and frontend build.";
  console.error(JSON.stringify({ level: "error", code, message }));
  process.exitCode = 1;
});
