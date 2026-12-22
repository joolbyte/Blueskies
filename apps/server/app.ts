import { accounts } from "./accounts.ts";
import { resolve } from "node:path";
import { accessSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import {
  healthPath,
  healthQuery,
  healthResponse,
  errorResponse,
} from "../../packages/shared/api.ts";
import { openDatabase } from "./database.ts";

function failure(code: string, message: string) {
  return errorResponse.parse({ error: { code, message } });
}
export function createApp(
  dataDir: string,
  { serveWeb = true, logger = true, secure = false } = {},
) {
  if (serveWeb) accessSync("dist/web/index.html");
  const db = openDatabase(dataDir);
  const app = Fastify({
    logger,
    trustProxy: secure ? "loopback" : false,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
  });
  app.register(async (api) => accounts(api, db.db, secure));
  app.addHook("onRequest", async (_req, res) => {
    res
      .header("X-Content-Type-Options", "nosniff")
      .header("X-Frame-Options", "DENY");
  });
  app.addHook("onClose", async () => db.close());
  app.addHook("onResponse", async (req, res) => {
    req.log.info(
      {
        route: req.routeOptions.url,
        status: res.statusCode,
        ms: res.elapsedTime,
      },
      "Request completed",
    );
  });
  app.setNotFoundHandler((_req, res) =>
    res.code(404).send(failure("NOT_FOUND", "Resource not found.")),
  );
  app.setErrorHandler((err, _req, res) => {
    const status =
      err instanceof Error && "statusCode" in err ? err.statusCode : undefined;
    if (status === 429)
      return res
        .code(429)
        .send(
          failure(
            "RATE_LIMIT",
            "Too many attempts. Wait one minute and try again.",
          ),
        );
    if (status === 413)
      return res
        .code(413)
        .send(
          failure(
            "TOO_LARGE",
            "Request too large. Pictures must be 2 MiB or smaller.",
          ),
        );
    if (typeof status === "number" && status >= 400 && status < 500)
      return res
        .code(status)
        .send(failure("INVALID_REQUEST", "Check your request and try again."));
    return res
      .code(500)
      .send(failure("INTERNAL_ERROR", "Server error. Try again later."));
  });
  app.get(healthPath, (req, res) => {
    res.header("Cache-Control", "no-store");
    if (!healthQuery.safeParse(req.query).success)
      return res
        .code(400)
        .send(
          failure(
            "INVALID_QUERY",
            "Remove query parameters from the health request.",
          ),
        );
    try {
      if (db.ready())
        return res.send(
          healthResponse.parse({ status: "ok", database: "ready" }),
        );
    } catch {
      req.log.error("Database check failed");
    }
    return res
      .code(503)
      .send(
        failure(
          "DATABASE_UNAVAILABLE",
          "Check database access and restart Blueskies.",
        ),
      );
  });
  if (serveWeb) app.register(fastifyStatic, { root: resolve("dist/web") });
  return app;
}
