import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { issueCode } from "./credentials.ts";
import { openDatabase } from "./database.ts";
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
  const instances = [app];
  t.after(async () => {
    for (const instance of instances) await instance.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    app,
    dir,
    restart: () => {
      const next = createApp(dir, options);
      instances.push(next);
      return next;
    },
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
    // Recreate the pre-owner migration state before restarting.
    db.exec(
      "DROP TABLE owner; DROP TABLE access_code; DELETE FROM __drizzle_migrations WHERE created_at=(SELECT max(created_at) FROM __drizzle_migrations)",
    );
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

function hostCode(dir: string) {
  const connection = openDatabase(dir);
  try {
    return issueCode(connection.db).code;
  } finally {
    connection.close();
  }
}
const headers = { "x-blueskies": "1" };
const credentials = () => ({
  username: "Sky",
  password: randomBytes(20).toString("hex"),
});
test("private endpoints, cross-site requests and login limits", async (t) => {
  const { app } = fixture(t);
  for (const path of ["profile", "events", "avatar"])
    assert.equal((await app.inject(`/api/${path}`)).statusCode, 401);
  const url = "/api/login";
  for (const h of [{}, { ...headers, origin: "https://other.example" }])
    assert.equal(
      (await app.inject({ method: "POST", url, headers: h })).statusCode,
      403,
    );
  for (let i = 0; i < 9; i++)
    assert.equal(
      (await app.inject({ method: "POST", url, headers })).statusCode,
      i === 8 ? 429 : 403,
    );
});
test("one-time setup, private profile and avatar survive restart and password recovery", async (t) => {
  const { app, dir, restart } = fixture(t);
  const user = credentials();
  const payload = { ...user, timezone: "Europe/Oslo", code: hostCode(dir) };
  const setup = () =>
    app.inject({ method: "POST", url: "/api/setup", headers, payload });
  const wrong = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers,
    payload: { ...payload, code: "invalid" },
  });
  assert.equal(wrong.statusCode, 403);
  const race = await Promise.all([setup(), setup()]);
  assert.deepEqual(race.map((r) => r.statusCode).sort(), [200, 403]);
  const other = await setup();
  assert.equal(other.statusCode, 409);
  await app.close();
  const next = restart();

  const login = () =>
    next.inject({ method: "POST", url: "/api/login", headers, payload: user });
  const signed = await login();
  assert.equal(signed.statusCode, 200);
  assert.match(
    String(signed.headers["set-cookie"]),
    /HttpOnly; SameSite=Strict/i,
  );
  const auth = {
    ...headers,
    cookie: `${signed.cookies[0].name}=${signed.cookies[0].value}`,
  };
  const base = await next.listen({ port: 0, host: "127.0.0.1" });
  const stream = await fetch(`${base}/api/events`, { headers: auth });
  assert.equal(stream.status, 200);
  assert.match(stream.headers.get("content-type") ?? "", /text\/event-stream/);
  await stream.body?.cancel();
  const profile = {
    ...signed.json().profile,
    displayName: "Cloud",
    birthday: "2000-02-29",
    status: "Away",
    biography: "Hello",
  };
  const put = (value: typeof profile) =>
    next.inject({
      method: "PUT",
      url: "/api/profile",
      headers: auth,
      payload: value,
    });
  assert.equal(
    (await put({ ...profile, timezone: "invalid" })).statusCode,
    400,
  );
  assert.equal((await put(profile)).statusCode, 200);
  const upload = (payload: Buffer) =>
    next.inject({
      method: "PUT",
      url: "/api/avatar",
      headers: { ...auth, "content-type": "image/png" },
      payload,
    });
  assert.equal((await upload(Buffer.from("invalid"))).statusCode, 400);
  assert.equal((await upload(Buffer.alloc(2097153))).statusCode, 413);
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  assert.equal((await upload(png)).statusCode, 200);
  const avatar = await next.inject({ url: "/api/avatar", headers: auth });
  assert.equal((await sharp(avatar.rawPayload).metadata()).width, 256);
  const password = credentials().password;
  const changed = await next.inject({
    method: "POST",
    url: "/api/password",
    headers: auth,
    payload: { current: user.password, password },
  });
  assert.equal(changed.statusCode, 200);
  assert.equal(
    (await next.inject({ url: "/api/profile", headers: auth })).statusCode,
    401,
  );
  assert.equal((await login()).statusCode, 403);
  user.password = password;
  const active = await login();
  assert.equal(active.statusCode, 200);
  const activeHeaders = {
    ...headers,
    cookie: `blueskies=${active.cookies[0].value}`,
  };
  const code = hostCode(dir);
  const recover = () =>
    next.inject({
      method: "POST",
      url: "/api/recover",
      headers,
      payload: { code, password: credentials().password },
    });
  const recovered = await recover();
  assert.equal(recovered.statusCode, 200);
  assert.equal((await recover()).statusCode, 403);
  assert.equal(
    (await next.inject({ url: "/api/avatar", headers: activeHeaders }))
      .statusCode,
    401,
  );
  const reset = {
    ...headers,
    cookie: `blueskies=${recovered.cookies[0].value}`,
  };
  assert.equal(
    (await next.inject({ method: "POST", url: "/api/logout", headers: reset }))
      .statusCode,
    204,
  );
  assert.equal(
    (await next.inject({ url: "/api/profile", headers: reset })).statusCode,
    401,
  );
  await next.close();
  const last = restart();

  const data = await last.inject({
    method: "POST",
    url: "/api/recover",
    headers,
    payload: { code: hostCode(dir), password: credentials().password },
  });
  assert.deepEqual(data.json().profile, profile);
  assert.equal(data.json().hasAvatar, true);
});
