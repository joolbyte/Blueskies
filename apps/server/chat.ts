import { memoryRoutes, updateMemory } from "./memory.ts";
import { Readable } from "node:stream";
import { setTimeout as wait } from "node:timers/promises";
import { and, asc, count, eq, lte, ne } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import {
  submission,
  transcript,
  type ChatEvent,
} from "../../packages/shared/chat.ts";
import type { DB } from "./credentials.ts";
import { buddies, turns, messages } from "./schema.ts";
import { generate, OllamaError, ollamaRoutes } from "./ollama.ts";

export function typingMs(text: string, wpm: number) {
  if (!Number.isFinite(wpm) || wpm <= 0) throw RangeError("Invalid WPM");
  return Math.round(
    (Math.max(1, text.trim().split(/\s+/u).length) * 60000) / wpm,
  );
}
const columns = {
  id: messages.id,
  turnId: messages.turnId,
  role: messages.role,
  text: messages.text,
  at: messages.at,
};
const cursor = z.strictObject({ id: z.int().positive() });
type Route = { Params: { id: string } };
function fail(res: FastifyReply, message: string, status = 400) {
  return res.code(status).send({ error: { code: "CHAT", message } });
}

export function chatRoutes(
  app: FastifyInstance,
  db: DB,
  authorized: (req: FastifyRequest) => boolean,
) {
  ollamaRoutes(app, db, authorized);
  memoryRoutes(app, db);
  const streams = new Map<Readable, FastifyRequest>();
  function publish(event: ChatEvent) {
    const data = `data: ${JSON.stringify(event)}\n\n`;
    for (const [stream, req] of streams) {
      if (!authorized(req) || !stream.push(data)) {
        streams.delete(stream);
        stream.push(null);
      }
    }
  }
  app.get("/api/events", async (req, res) => {
    const stream = new Readable({ read() {} });
    stream.push(": connected\n\n");
    streams.set(stream, req);
    const timer = setInterval(() => {
      if (!authorized(req)) {
        streams.delete(stream);
        stream.push(null);
      } else stream.push(": keep-alive\n\n");
    }, 15000);
    stream.once("close", () => {
      streams.delete(stream);
      clearInterval(timer);
    });
    res.raw.once("close", () => stream.destroy());
    return res
      .header("X-Accel-Buffering", "no")
      .type("text/event-stream")
      .send(stream);
  });
  const running = new Map<string, AbortController>();
  let closing = false;
  app.addHook("preClose", async () => {
    closing = true;
    for (const controller of running.values()) controller.abort();
    for (const stream of streams.keys()) stream.push(null);
    streams.clear();
  });
  function pending(buddyId: string) {
    return and(eq(turns.buddyId, buddyId), ne(turns.state, "done"));
  }
  function next(buddyId: string) {
    return db
      .select()
      .from(turns)
      .where(pending(buddyId))
      .orderBy(asc(turns.id))
      .get();
  }
  function update(id: number, values: Partial<typeof turns.$inferInsert>) {
    db.update(turns).set(values).where(eq(turns.id, id)).run();
  }
  async function processQueue(buddyId: string, signal: AbortSignal) {
    while (!signal.aborted) {
      let extracted = false;
      try {
        extracted = await updateMemory(db, buddyId, signal);
      } catch {
        if (!signal.aborted)
          app.log.warn("Memory update failed; will retry on a later turn");
      }
      if (signal.aborted) return;
      const turn = next(buddyId);
      if (!turn && extracted) continue;
      if (!turn || turn.state === "failed") return;
      const { id: turnId, wpm } = turn;
      const ids = { buddyId, turnId };
      try {
        let plan = turn.remaining;
        if (!plan.length) {
          update(turnId, { state: "generating" });
          publish({ ...ids, type: "turn.started" });
          plan = await generate(db, buddyId, turnId, signal);
          if (signal.aborted) return;
        }
        if (turn.state === "pause" && turn.deadline)
          await wait(Math.max(0, turn.deadline - Date.now()), undefined, {
            signal,
          });
        const [text, ...remaining] = plan;
        const deadline =
          turn.state === "typing" && turn.deadline
            ? turn.deadline
            : Date.now() + typingMs(text, wpm);
        update(turnId, { state: "typing", remaining: plan, deadline });
        publish({ ...ids, type: "typing.started", deadline });
        // Timers may wake just before a persisted wall-clock deadline.
        while (Date.now() < deadline)
          await wait(deadline - Date.now(), undefined, { signal });
        if (signal.aborted) return;
        const message = db.transaction((tx) => {
          const delivered = tx
            .insert(messages)
            .values({
              ...ids,
              role: "assistant",
              text,
              at: Date.now(),
              unread: true,
            })
            .returning(columns)
            .get();
          tx.update(turns)
            .set({
              remaining,
              state: remaining.length ? "pause" : "done",
              deadline: remaining.length ? Date.now() + 700 : null,
            })
            .where(eq(turns.id, turnId))
            .run();
          return delivered;
        });
        publish({ ...ids, type: "typing.stopped" });
        publish({ ...ids, type: "message.delivered", message });
      } catch (e) {
        if (signal.aborted) return;
        update(turnId, {
          state: "failed",
          deadline: null,
          error:
            e instanceof OllamaError
              ? e.message
              : "Reply interrupted. Please retry.",
        });
        publish({ ...ids, type: "turn.failed" });
        return;
      }
    }
  }
  function start(buddyId: string) {
    if (closing || running.has(buddyId)) return;
    const controller = new AbortController();
    running.set(buddyId, controller);
    void processQueue(buddyId, controller.signal)
      .catch(() => app.log.error("Conversation storage failure"))
      .finally(() => running.delete(buddyId));
  }
  app.addHook("onReady", async () => {
    db.update(turns)
      .set({
        state: "failed",
        error: "Generation interrupted by restart. Retry this reply.",
      })
      .where(eq(turns.state, "generating"))
      .run();
    for (const { buddyId } of db
      .selectDistinct({ buddyId: turns.buddyId })
      .from(turns)

      .all())
      start(buddyId);
  });
  function find(id: string) {
    return db
      .select({ character: buddies.character })
      .from(buddies)
      .where(eq(buddies.id, id))
      .get();
  }
  app.get("/api/unread", async () => {
    const counts = db
      .select({ buddyId: messages.buddyId, total: count() })
      .from(messages)
      .where(eq(messages.unread, true))
      .groupBy(messages.buddyId)
      .all();
    return Object.fromEntries(counts.map((c) => [c.buddyId, c.total]));
  });
  app.get<Route>("/api/chats/:id", async (req, res) => {
    const { id } = req.params;
    if (!find(id)) return fail(res, "Buddy no longer exists.", 404);
    const active = next(id);
    const queued =
      db.select({ n: count() }).from(turns).where(pending(id)).get()?.n ?? 0;
    return transcript.parse({
      messages: db
        .select(columns)
        .from(messages)
        .where(eq(messages.buddyId, id))
        .orderBy(messages.id)
        .all(),
      active: active
        ? {
            id: active.id,
            state: active.state,
            error: active.error,
            deadline: active.deadline,
          }
        : null,
      queued: Math.max(0, queued - 1),
    });
  });
  app.post<Route>("/api/chats/:id", async (req, res) => {
    const buddyId = req.params.id;
    const buddy = find(buddyId);
    if (!buddy) return fail(res, "Buddy no longer exists.", 404);
    const input = submission.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        "Enter a message of 1–4,000 characters and a valid submission ID.",
      );
    const { key, text } = input.data;
    const prior = db.select().from(turns).where(eq(turns.key, key)).get();
    if (prior) {
      const original = db
        .select(columns)
        .from(messages)
        .where(and(eq(messages.turnId, prior.id), eq(messages.role, "user")))
        .get();
      if (prior.buddyId !== buddyId || original?.text !== text)
        return fail(res, "Submission ID already used.", 409);
      return original;
    }
    const message = db.transaction((tx) => {
      const turn = tx
        .insert(turns)
        .values({
          key,
          buddyId,
          state: "queued",
          wpm: buddy.character.wpm,
          remaining: [],
        })
        .returning()
        .get();
      return tx
        .insert(messages)
        .values({
          buddyId,
          turnId: turn.id,
          role: "user",
          text,
          at: Date.now(),
          unread: false,
        })
        .returning(columns)
        .get();
    });
    publish({
      buddyId,
      turnId: message.turnId,
      type: "message.delivered",
      message,
    });
    start(buddyId);
    return message;
  });
  app.post<Route>("/api/chats/:id/read", async (req, res) => {
    const buddyId = req.params.id;
    const input = cursor.safeParse(req.body);
    if (!input.success) return fail(res, "Invalid message ID.");
    const last = db
      .select({ turnId: messages.turnId })
      .from(messages)
      .where(and(eq(messages.buddyId, buddyId), eq(messages.id, input.data.id)))
      .get();
    if (!last) return fail(res, "Message not found.", 404);
    const result = db
      .update(messages)
      .set({ unread: false })
      .where(
        and(
          eq(messages.buddyId, buddyId),
          eq(messages.unread, true),
          lte(messages.id, input.data.id),
        ),
      )
      .run();
    if (result.changes) publish({ buddyId, turnId: last.turnId, type: "read" });
    return { ok: true };
  });
  app.post<Route>("/api/chats/:id/retry", async (req, res) => {
    const buddyId = req.params.id;
    const input = cursor.safeParse(req.body);
    const turn = next(buddyId);
    if (!input.success || turn?.id !== input.data.id || turn.state !== "failed")
      return fail(res, "This turn is no longer awaiting retry.", 409);
    update(turn.id, { state: "queued", error: null });
    start(buddyId);
    return { ok: true };
  });
  return (buddyId: string) => {
    running.get(buddyId)?.abort();
    publish({ buddyId, type: "deleted", turnId: 0 });
  };
}
