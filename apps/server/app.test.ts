import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { typingMs } from "./chat.ts";
import { parseReply } from "./ollama.ts";
import { transcript } from "../../packages/shared/chat.ts";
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
      "DROP TABLE memory_episode; DROP TABLE character_memory; DROP TABLE message; DROP TABLE reply_turn; DROP TABLE ollama; DROP TABLE connection; DROP TABLE buddy; DROP TABLE contact_group; DROP TABLE owner; DROP TABLE access_code; DELETE FROM __drizzle_migrations WHERE created_at>(SELECT min(created_at) FROM __drizzle_migrations)",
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

async function client(
  app: ReturnType<typeof createApp>,
  user: ReturnType<typeof credentials>,
  dir?: string,
) {
  const auth = await app.inject({
    method: "POST",
    url: dir ? "/api/setup" : "/api/login",
    headers,
    payload: dir ? { ...user, timezone: "UTC", code: hostCode(dir) } : user,
  });
  assert.equal(auth.statusCode, 200);
  const cookie = `blueskies=${auth.cookies[0].value}`;
  return async (
    path: string,
    method: "POST" | "GET" | "PUT" | "DELETE" = "GET",
    payload?: object,
    status = 200,
  ) => {
    const response = await app.inject({
      url: `/api/${path}`,
      method,
      headers: { ...headers, cookie },
      payload,
    });
    assert.equal(response.statusCode, status);
    return response.json();
  };
}
const character = {
  name: "Pip",
  age: 25,
  birthday: "",
  pronouns: "they",
  location: "",
  status: "Away",
  personalMessage: "hi",
  biography: "",
  interests: "music",
  personality: "quiet",
  tone: "wry",
  capitalization: "lowercase",
  punctuation: "sparse",
  slang: "lol",
  messageStyle: "short",
  brief: "  Collects records.\n",
  relationship: "school friend",
  model: "example:1",
  wpm: 42,
};
test("private buddies, groups, links, restart and portable presets", async (t) => {
  const first = fixture(t);
  const second = fixture(t);
  const user = credentials();
  const send = await client(first.app, user, first.dir);
  const group = (await send("groups", "POST", { name: "School" })).groups[0];
  await send("groups", "POST", { name: "School" }, 409);
  await send(`groups/${group.id}`, "PUT", { name: "Friends" });
  const input = { character, groupId: null, connections: [], unresolved: [] };
  const pip = await send("buddies", "POST", input);
  const png = await sharp({
    create: { width: 15, height: 10, channels: 3, background: "pink" },
  })
    .png()
    .toBuffer();
  const other = {
    ...input,
    character: { ...character, name: "Rain" },
    connections: [pip.id],
  };
  const rain = await send("buddies", "POST", {
    ...other,
    avatar: `data:image/png;base64,${png.toString("base64")}`,
  });
  const path = `buddies/${rain.id}`;
  for (const url of ["buddies", `${path}/preset`, `${path}/avatar`])
    assert.equal((await first.app.inject(`/api/${url}`)).statusCode, 401);
  await send(path, "PUT", { ...other, connections: [rain.id] }, 400);
  await send(path, "PUT", { ...other, groupId: group.id });
  await first.app.close();
  const after = await client(first.restart(), user);
  const file = await after(`${path}/preset`);
  assert.deepEqual(file.character, other.character);
  assert.deepEqual(file.connections, ["Pip"]);
  assert.equal(file.group, "Friends");
  assert.match(file.avatar, /^data:image\/png;base64,/);
  assert.ok(!JSON.stringify(file).includes(pip.id));
  const fresh = await client(second.app, user, second.dir);
  for (const bad of [
    { version: 2 },
    { character: { ...character, wpm: 0 } },
    { character: { ...character, birthday: "2000-01-01" } },
    { avatar: "data:image/png;base64,YWJj" },
    { password: "unexpected" },
  ]) {
    await fresh("buddies/import", "POST", { ...file, ...bad }, 400);
  }
  assert.deepEqual(await fresh("buddies"), { buddies: [], groups: [] });
  const copy = await fresh("buddies/import", "POST", file);
  assert.notEqual(copy.id, rain.id);
  assert.deepEqual(copy.directory.buddies[0].connections, []);
  assert.deepEqual(copy.directory.buddies[0].unresolved, ["Pip"]);
  assert.deepEqual(await fresh(`buddies/${copy.id}/preset`), file);
  const removed = await after(`buddies/${pip.id}`, "DELETE");
  assert.deepEqual(removed.buddies[0].connections, []);
  const ungrouped = await after(`groups/${group.id}`, "DELETE");
  assert.equal(ungrouped.buddies[0].groupId, null);
  await after(path, "DELETE");
  await after(`${path}/avatar`, "GET", undefined, 404);
});

test("WPM pacing, explicit message boundaries and safe text fallback", () => {
  assert.equal(typingMs("one two three four five six", 30), 12000);
  assert.equal(typingMs("one two three four five six", 60), 6000);
  assert.equal(typingMs(" 😃 ", 120), 500);
  assert.equal(typingMs("a\n b\t c", 60), 3000);
  assert.throws(() => typingMs("hi", 0));
  assert.deepEqual(parseReply("hello\nthere"), ["hello\nthere"]);
  assert.deepEqual(parseReply('{"messages":["hi","hii*"]}'), ["hi", "hii*"]);
  for (const value of [
    "",
    " ",
    "{",
    "[]",
    '{"messages":[""]}',
    '{"messages":["hi",2]}',
    "a".repeat(2001),
  ])
    assert.throws(() => parseReply(value));
});

test("Ollama queue, unread cursor, duplicate sends, interrupted replies and explicit retry", async (t) => {
  const { app, dir, restart } = fixture(t);
  const user = credentials();
  let send = await client(app, user, dir);
  const requests: Array<{
    model: string;
    messages: Array<{ role: string; content: string }>;
  }> = [];
  let content = '{"messages":["first reply here","second"]}';
  let models = ["example:1", "default"];
  let memoryFailure = false;
  const mock = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/tags")
      return res.end(
        JSON.stringify({ models: models.map((name) => ({ name })) }),
      );
    if (req.url !== "/api/chat") {
      res.writeHead(404);
      return res.end();
    }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (body.messages[0].content.startsWith("Extract lasting memories")) {
      const { turn } = JSON.parse(body.messages[1].content);
      const remembers = turn.some(
        (m: { text: string }) => m.text === "hello, I like tea",
      );
      if (memoryFailure)
        return res.end(
          JSON.stringify({ done: true, message: { content: "invalid" } }),
        );
      return res.end(
        JSON.stringify({
          done: true,
          message: {
            content: JSON.stringify({
              memories: remembers
                ? [
                    {
                      key: "favorite drink",
                      kind: "preference",
                      text: "The owner likes tea",
                      importance: 5,
                      sourceIds: [turn[0].id],
                    },
                  ]
                : [],
              relationship: remembers ? "Old friends" : "",
              summary: remembers ? "They discussed tea." : "A conversation.",
            }),
          },
        }),
      );
    }
    requests.push(body);
    if (content === "hang") return;
    res.end(JSON.stringify({ done: true, message: { content } }));
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  t.after(() => {
    mock.closeAllConnections();
    mock.close();
  });
  const address = mock.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  for (const path of ["ollama", "unread", "chats/unknown"])
    assert.equal((await app.inject(`/api/${path}`)).statusCode, 401);
  await send("ollama/check", "POST", { url: "file:///etc" }, 400);
  await send("ollama/check", "POST", { url: `${url}/api` }, 400);
  assert.deepEqual(await send("ollama/check", "POST", { url }), models);
  await send("ollama", "PUT", { url, model: "missing" }, 400);
  await send("ollama", "PUT", { url, model: "default" });
  const input = {
    character: { ...character, wpm: 600 },
    groupId: null,
    connections: [],
    unresolved: [],
  };
  const { id } = await send("buddies", "POST", input);
  const path = `chats/${id}`;
  async function until(state: string | undefined) {
    for (let i = 0; i < 300; i++) {
      const snapshot = transcript.parse(await send(path));
      if (snapshot.active?.state === state) return snapshot;
      await delay(15);
    }
    throw Error(`Expected ${state}`);
  }
  const first = { text: "hello, I like tea", key: randomUUID() };
  const saved = await send(path, "POST", first);
  assert.deepEqual(await send(path, "POST", first), saved);
  await send(path, "POST", { ...first, text: "different" }, 409);
  const typing = await until("typing");
  assert.equal(typing.messages.length, 1);
  assert.ok(typing.active?.deadline);
  assert.ok(!JSON.stringify(typing).includes("first reply"));
  await send(path, "POST", { text: "another", key: randomUUID() });
  assert.equal((await send(path)).queued, 1);
  const paused = await until("pause");
  assert.ok(paused.messages[2].at >= typing.active.deadline - 2);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].model, "example:1");
  assert.match(requests[0].messages[0].content, /Collects records/);
  assert.match(requests[0].messages[0].content, /school friend/);
  assert.match(requests[0].messages[0].content, /UTC/);
  assert.equal(requests[0].messages.at(-1)?.content, "hello, I like tea");
  await app.close();
  content = "plain reply";
  const next = restart();
  send = await client(next, user);
  const done = await until(undefined);
  assert.equal(requests.length, 2);
  assert.deepEqual(
    done.messages.map((m) => m.text),
    [
      "hello, I like tea",
      "another",
      "first reply here",
      "second",
      "plain reply",
    ],
  );
  assert.deepEqual(
    requests[1].messages.slice(1).map((m) => m.content),
    ["hello, I like tea", "first reply here", "second", "another"],
  );
  assert.deepEqual(await send(path, "POST", first), saved);
  assert.match(requests[1].messages[0].content, /likes tea/);
  const memoryPath = `${path}/memory`;
  assert.equal((await next.inject(`/api/${memoryPath}`)).statusCode, 401);
  const remembered = await send(memoryPath);
  assert.equal(remembered.memories[0].text, "The owner likes tea");
  assert.deepEqual(remembered.memories[0].sourceIds, [saved.id]);
  assert.equal(remembered.relationship, "Old friends");
  assert.deepEqual(await send("unread"), { [id]: 3 });
  await send(`${path}/read`, "POST", { id: done.messages[2].id });
  assert.deepEqual(await send("unread"), { [id]: 2 });
  models = ["default"];
  const bad = await send(path, "POST", {
    key: randomUUID(),
    text: "missing model",
  });
  assert.match((await until("failed")).active?.error ?? "", /unavailable/);
  await send(`buddies/${id}`, "PUT", {
    ...input,
    character: { ...input.character, model: "" },
  });
  content = '{"messages":[]}';
  const retry = () => send(`${path}/retry`, "POST", { id: bad.turnId });
  await retry();
  assert.match((await until("failed")).active?.error ?? "", /Invalid reply/);
  content = "hang";
  await retry();
  await until("generating");
  await next.close();
  send = await client(restart(), user);
  assert.match((await until("failed")).active?.error ?? "", /restart/);
  content = "ok";
  await retry();
  const final = await until(undefined);
  assert.equal(requests.at(-1)?.model, "default");
  assert.deepEqual(
    final.messages.slice(5).map((m) => m.text),
    ["missing model", "ok"],
  );
  assert.deepEqual(final.messages.slice(0, 5), done.messages);
  await send(`${path}/retry`, "POST", { id: bad.turnId }, 409);
  for (let i = 0; i < 17; i++) {
    await send(path, "POST", { key: randomUUID(), text: `filler ${i}` });
    await until(undefined);
  }
  await send(path, "POST", { key: randomUUID(), text: "Do you remember tea?" });
  const long = await until(undefined);
  assert.ok(long.messages.length > 32);
  assert.match(requests.at(-1)?.messages[0].content ?? "", /likes tea/);
  assert.match(requests.at(-1)?.messages[0].content ?? "", /discussed tea/);
  assert.ok((requests.at(-1)?.messages.length ?? 0) <= 34);
  let currentMemory = await send(memoryPath);
  for (
    let i = 0;
    currentMemory.cursor !== long.messages.at(-1)?.turnId && i < 100;
    i++
  ) {
    await delay(15);
    currentMemory = await send(memoryPath);
  }
  const corrected = await send(memoryPath, "POST", {
    action: "correct",
    key: "favorite drink",
    text: "The owner likes coffee",
    revision: currentMemory.revision,
  });
  assert.equal(corrected.memories[0].text, "The owner likes coffee");
  const removed = await send(memoryPath, "POST", {
    action: "remove",
    key: "favorite drink",
    revision: corrected.revision,
  });
  assert.equal(removed.memories[0].removed, true);
  const other = await send("buddies", "POST", input);
  assert.deepEqual((await send(`chats/${other.id}/memory`)).memories, []);
  memoryFailure = true;
  await send(path, "POST", { key: randomUUID(), text: "memory failure test" });
  const afterFailure = await until(undefined);
  assert.equal(afterFailure.messages.at(-1)?.text, "ok");
  assert.deepEqual(
    afterFailure.messages.slice(0, long.messages.length),
    long.messages,
  );
  await send(`buddies/${id}`, "DELETE");
  await send(path, "GET", undefined, 404);
  assert.deepEqual(await send("unread"), {});
});
