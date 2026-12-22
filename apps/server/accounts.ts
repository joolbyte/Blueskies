import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import cookie from "@fastify/cookie";
import session from "@fastify/session";
import rateLimit from "@fastify/rate-limit";
import type {
  FastifyInstance,
  FastifyRequest,
  FastifyReply,
  Session,
} from "fastify";
import { sql } from "drizzle-orm";
import sharp from "sharp";
import {
  account,
  avatarLimit,
  changePassword,
  login,
  profile,
  recovery,
  setup,
} from "../../packages/shared/api.ts";
import { hashPassword, verify, matchesCode, type DB } from "./credentials.ts";
import { owner, accessCode } from "./schema.ts";

declare module "fastify" {
  interface Session {
    version?: number;
    deadline?: number;
  }
  interface FastifyContextConfig {
    publicAccess?: boolean;
  }
}

function reject(res: FastifyReply, status: number, message: string) {
  return res.code(status).send({
    error: {
      code: status === 401 ? "SIGN_IN_REQUIRED" : "ACCOUNT_ERROR",
      message,
    },
  });
}

export async function accounts(app: FastifyInstance, db: DB, secure: boolean) {
  const sessions = new Map<string, Session>();
  await app.register(cookie);
  await app.register(session, {
    secret: randomBytes(32).toString("hex"),
    cookieName: "blueskies",
    store: new session.MemoryStore(sessions),
    cookie: { httpOnly: true, sameSite: "strict", path: "/", secure },
    rolling: false,
    saveUninitialized: false,
  });
  await app.register(rateLimit, { global: false });
  const limited = { rateLimit: { max: 8, timeWindow: "1 minute" } };
  const publicAuth = { config: { ...limited, publicAccess: true } };
  const version = () =>
    db.select({ value: owner.version }).from(owner).get()?.value;
  function authorized(req: FastifyRequest) {
    const s = req.session;
    return (
      !!s.deadline &&
      s.deadline > Date.now() &&
      sessions.get(s.sessionStoreId)?.version === s.version &&
      s.version === version()
    );
  }
  async function signIn(req: FastifyRequest, value: number) {
    for (const [id, s] of sessions)
      if (!s.deadline || s.deadline <= Date.now()) sessions.delete(id);
    await req.session.regenerate();
    req.session.version = value;
    req.session.deadline = Date.now() + 12 * 3600000;
  }
  function snapshot() {
    return account.parse(
      db
        .select({
          username: owner.username,
          profile: owner.profile,
          hasAvatar: sql<boolean>`${owner.avatar} is not null`.mapWith(Boolean),
        })
        .from(owner)
        .get(),
    );
  }
  app.addHook("onRequest", async (req, res) => {
    res.header("Cache-Control", "no-store");
    if (secure && req.protocol !== "https")
      return reject(res, 403, "Use the HTTPS proxy to connect.");
    if (
      !["GET", "HEAD"].includes(req.method) &&
      (req.headers["x-blueskies"] !== "1" ||
        (req.headers["sec-fetch-site"] &&
          req.headers["sec-fetch-site"] !== "same-origin") ||
        (req.headers.origin &&
          req.headers.origin !== `${req.protocol}://${req.headers.host}`))
    )
      return reject(res, 403, "Submit from the Blueskies window.");
    if (!req.routeOptions.config.publicAccess && !authorized(req))
      return reject(res, 401, "Please sign in again.");
  });
  app.get("/api/session", { config: { publicAccess: true } }, async (req) => ({
    configured: !!version(),
    account: authorized(req) ? snapshot() : null,
  }));
  const invalidCode = (res: FastifyReply) =>
    reject(
      res,
      403,
      "Invalid or expired code. Run npm run owner on the host for a new code.",
    );
  for (const purpose of ["setup", "recover"] as const) {
    app.post(`/api/${purpose}`, publicAuth, async (req, res) => {
      const parsed = (purpose === "setup" ? setup : recovery).safeParse(
        req.body,
      );
      if (!parsed.success)
        return reject(res, 400, parsed.error.issues[0].message);
      const data = parsed.data;
      if (purpose === "setup" && version())
        return reject(res, 409, "An owner already exists. Sign in instead.");
      if (
        !db
          .select()
          .from(accessCode)
          .where(matchesCode(data.code, purpose))
          .get()
      )
        return invalidCode(res);
      const passwordHash = await hashPassword(data.password);
      const result = db.transaction((tx) => {
        if (
          !tx.delete(accessCode).where(matchesCode(data.code, purpose)).run()
            .changes
        )
          return;
        if (purpose === "setup") {
          const data = setup.parse(req.body);
          tx.insert(owner)
            .values({
              id: 1,
              username: data.username,
              passwordHash,
              profile: {
                displayName: data.username,
                timezone: data.timezone,
                status: "Online",
                birthday: "",
                personalMessage: "",
                biography: "",
                location: "",
                pronouns: "",
              },
            })
            .run();
        } else
          tx.update(owner)
            .set({ passwordHash, version: sql`${owner.version}+1` })
            .run();
        return version();
      });
      if (!result) return invalidCode(res);
      await signIn(req, result);
      return snapshot();
    });
  }
  app.post("/api/login", publicAuth, async (req, res) => {
    const input = login.safeParse(req.body);
    const user = db.select().from(owner).get();
    if (
      !input.success ||
      !user ||
      !(await verify(input.data.password, user.passwordHash)) ||
      input.data.username !== user.username ||
      user.version !== version()
    )
      return reject(res, 403, "Check your username and password.");
    await signIn(req, user.version);
    return snapshot();
  });
  app.post("/api/logout", async (req, res) => {
    await req.session.destroy();
    res.clearCookie("blueskies", { path: "/", secure });
    return res.code(204).send();
  });
  app.post("/api/password", { config: limited }, async (req, res) => {
    const input = changePassword.safeParse(req.body);
    if (!input.success) return reject(res, 400, input.error.issues[0].message);
    const user = db.select().from(owner).get();
    if (!user || !(await verify(input.data.current, user.passwordHash)))
      return reject(res, 403, "Check your current password.");
    const passwordHash = await hashPassword(input.data.password);
    if (!authorized(req)) return reject(res, 401, "Please sign in again.");
    db.transaction((tx) => {
      tx.update(owner)
        .set({ passwordHash, version: user.version + 1 })
        .run();
      tx.delete(accessCode).run();
    });
    await signIn(req, user.version + 1);
    return snapshot();
  });
  app.put("/api/profile", async (req, res) => {
    const parsed = profile.safeParse(req.body);
    if (!parsed.success)
      return reject(res, 400, parsed.error.issues[0].message);
    db.update(owner).set({ profile: parsed.data }).run();
    return snapshot();
  });
  app.get("/api/profile", async () => snapshot());
  app.addContentTypeParser(
    ["image/png", "image/jpeg"],
    { parseAs: "buffer", bodyLimit: avatarLimit },
    (_req, body, done) => done(null, body),
  );
  app.put("/api/avatar", { bodyLimit: avatarLimit }, async (req, res) => {
    let avatar: Buffer;
    try {
      if (!Buffer.isBuffer(req.body)) throw Error();
      const signature =
        req.headers["content-type"] === "image/png"
          ? "89504e470d0a1a0a"
          : "ffd8ff";
      if (
        req.body.subarray(0, signature.length / 2).toString("hex") !== signature
      )
        throw Error();
      const image = sharp(req.body, {
        limitInputPixels: 16000000,
        failOn: "warning",
      });
      const info = await image.metadata();
      if (
        !["png", "jpeg"].includes(info.format) ||
        req.headers["content-type"] !== `image/${info.format}` ||
        (info.pages ?? 1) > 1
      )
        throw Error();
      avatar = await image.rotate().resize(256, 256).png().toBuffer();
    } catch {
      return reject(
        res,
        400,
        "Choose a valid JPEG or PNG up to 2 MiB and 16 megapixels.",
      );
    }
    if (!authorized(req)) return reject(res, 401, "Please sign in again.");
    db.update(owner).set({ avatar }).run();
    return snapshot();
  });
  app.delete("/api/avatar", async () => {
    db.update(owner).set({ avatar: null }).run();
    return snapshot();
  });
  app.get("/api/avatar", async (_req, res) => {
    const avatar = db.select({ value: owner.avatar }).from(owner).get()?.value;
    return avatar
      ? res.type("image/png").send(avatar)
      : reject(res, 404, "No picture selected.");
  });
  const streams = new Set<Readable>();
  app.addHook("preClose", async () => {
    for (const stream of streams) stream.push(null);
  });
  app.get("/api/events", async (req, res) => {
    const stream = new Readable({ read() {} });
    stream.push(": connected\n\n");
    const timer = setInterval(() => {
      if (!authorized(req)) stream.push(null);
      else stream.push(": keep-alive\n\n");
    }, 15000);
    streams.add(stream);
    stream.once("close", () => {
      streams.delete(stream);
      clearInterval(timer);
    });
    res.raw.once("close", () => stream.destroy());
    return res.type("text/event-stream").send(stream);
  });
}
