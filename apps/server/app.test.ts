import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Database from "better-sqlite3";
import {
  errorResponse,
  healthResponse,
  healthPath,
} from "../../packages/shared/api.ts";
import { createApp } from "./app.ts";
import { config } from "./config.ts";

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "blueskies-"));
  const options = { serveWeb: false, logger: false };
  const app = createApp(dir, options);
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    app,
    restart: () => createApp(dir, options),
    database: () =>
      new Database(join(dir, "blueskies.sqlite"), { fileMustExist: true }),
  };
}
test("local defaults and invalid configuration", () => {
  assert.equal(config({}).host, "127.0.0.1");
  assert.equal(config({}).port, 3000);
  assert.equal(config({ BLUESKIES_PORT: "3100" }).port, 3100);
  for (const port of ["", "0", "-1", "65536", "1.5", "1e2"])
    assert.throws(() => config({ BLUESKIES_PORT: port }), /BLUESKIES_PORT/);
  assert.throws(() => config({ BLUESKIES_DATA_DIR: " " }));
  assert.throws(() => config({ BLUESKIES_DATA_DIR: "dist/web/private" }));
  assert.throws(() => config({ BLUESKIES_HOST: "http://localhost" }));
});
test("migration preserves installation across restart", async (t) => {
  const { app, restart, database } = fixture(t);
  const first = await app.inject(healthPath);
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers["cache-control"], "no-store");
  assert.deepEqual(healthResponse.parse(first.json()), {
    status: "ok",
    database: "ready",
  });
  await app.close();
  const db = database();
  try {
    db.exec("UPDATE installation SET created_at='2026-01-01 00:00:00'");
    const next = restart();
    try {
      assert.equal((await next.inject(healthPath)).statusCode, 200);
      assert.deepEqual(
        db.prepare("SELECT created_at FROM installation").all(),
        [{ created_at: "2026-01-01 00:00:00" }],
      );
    } finally {
      await next.close();
    }
  } finally {
    db.close();
  }
});
test("health depends on a live database read", async (t) => {
  const { app, database } = fixture(t);
  const db = database();
  try {
    db.exec("DROP TABLE installation");
  } finally {
    db.close();
  }
  const response = await app.inject(healthPath);
  assert.equal(response.statusCode, 503);
  assert.equal(
    errorResponse.parse(response.json()).error.code,
    "DATABASE_UNAVAILABLE",
  );
  assert.doesNotMatch(response.body, /sqlite|installation/i);
});
test("bad input and unknown endpoints return safe errors", async (t) => {
  const { app } = fixture(t);
  for (const [url, status] of [
    [`${healthPath}?secret=value`, 400],
    ["/api/secret", 404],
  ] as const) {
    const response = await app.inject(url);
    assert.equal(response.statusCode, status);
    errorResponse.parse(response.json());
    assert.doesNotMatch(response.body, /secret/);
  }
});
