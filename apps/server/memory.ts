import { and, asc, eq, gt, lt, lte } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { memoryEdit, type MemoryState } from "../../packages/shared/memory.ts";
import type { DB } from "./credentials.ts";
import { buddies, episodes, memory, messages, turns } from "./schema.ts";
import { extract } from "./ollama.ts";

type Store = Pick<DB, "select" | "insert">;
export function readMemory(db: Store, buddyId: string): MemoryState {
  return (
    db.select().from(memory).where(eq(memory.buddyId, buddyId)).get()
      ?.state ?? {
      cursor: 0,
      summaryCursor: 0,
      summary: "",
      relationship: "",
      relationshipSources: [],
      memories: [],
      revision: 0,
    }
  );
}

function save(db: Store, buddyId: string, state: MemoryState) {
  db.insert(memory)
    .values({ buddyId, state })
    .onConflictDoUpdate({ target: memory.buddyId, set: { state } })
    .run();
}

function terms(text: string) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

export function retrieve(state: MemoryState, query: string) {
  const words = terms(query);
  const ranked = state.memories
    .filter((m) => !m.removed)
    .map((m) => ({
      memory: m,
      score:
        10 *
          [...terms(`${m.key} ${m.text}`)].filter((word) => words.has(word))
            .length +
        m.importance +
        Math.max(0, 2 - (Date.now() - m.updatedAt) / 86400000 / 30),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.memory.updatedAt - a.memory.updatedAt ||
        a.memory.key.localeCompare(b.memory.key),
    );
  let budget = 3500;
  const selected: string[] = [];
  for (const { memory: item } of ranked.slice(0, 12)) {
    if (item.text.length > budget) continue;
    selected.push(item.text);
    budget -= item.text.length;
  }
  return selected;
}

// Only compact complete turns which have entirely left the recent window.
export function olderSummary(db: DB, buddyId: string, beforeTurn: number) {
  const state = readMemory(db, buddyId);
  const older = db
    .select()
    .from(episodes)
    .where(
      and(
        eq(episodes.buddyId, buddyId),
        gt(episodes.turnId, state.summaryCursor),
        lt(episodes.turnId, beforeTurn),
      ),
    )
    .orderBy(asc(episodes.turnId))
    .limit(100)
    .all();
  if (older.length) {
    state.summary = [state.summary, ...older.map((e) => e.summary)]
      .filter(Boolean)
      .join("\n")
      .slice(-4000);
    state.summaryCursor = older.at(-1)?.turnId ?? state.summaryCursor;
    state.revision++;
    save(db, buddyId, state);
  }
  return state;
}

export async function updateMemory(
  db: DB,
  buddyId: string,
  signal: AbortSignal,
) {
  if (signal.aborted) return false;
  const previous = readMemory(db, buddyId);
  const turn = db
    .select()
    .from(turns)
    .where(
      and(
        eq(turns.buddyId, buddyId),
        eq(turns.state, "done"),
        gt(turns.id, previous.cursor),
      ),
    )
    .orderBy(asc(turns.id))
    .get();
  if (!turn) return false;
  const source = db
    .select({ id: messages.id, role: messages.role, text: messages.text })
    .from(messages)
    .where(and(eq(messages.buddyId, buddyId), eq(messages.turnId, turn.id)))
    .orderBy(asc(messages.id))
    .all();
  const result = await extract(db, buddyId, previous, source, signal);
  if (signal.aborted) return false;
  const ids = new Set(source.map((m) => m.id));
  if (result.memories.some((m) => m.sourceIds.some((id) => !ids.has(id))))
    throw Error("Invalid memory provenance");
  db.transaction((tx) => {
    const state = readMemory(tx, buddyId);
    if (state.revision !== previous.revision) return;
    for (const item of result.memories) {
      const existing = state.memories.find((m) => m.key === item.key);
      if (existing?.ownerEdited) continue;
      const entry = {
        ...item,
        sourceIds: [
          ...new Set([...(existing?.sourceIds ?? []), ...item.sourceIds]),
        ],
        updatedAt: Date.now(),
        removed: false,
        ownerEdited: false,
      };
      if (existing) Object.assign(existing, entry);
      else state.memories.push(entry);
    }
    if (result.relationship && result.relationship !== state.relationship) {
      state.relationship = result.relationship;
      state.relationshipSources = [
        ...new Set([...state.relationshipSources, ...ids]),
      ];
    }
    state.cursor = turn.id;
    state.revision++;
    tx.insert(episodes)
      .values({ buddyId, turnId: turn.id, summary: result.summary })
      .run();
    save(tx, buddyId, state);
  });
  return true;
}

export function memoryRoutes(app: FastifyInstance, db: DB) {
  type Route = { Params: { id: string } };
  function exists(id: string) {
    return !!db
      .select({ id: buddies.id })
      .from(buddies)
      .where(eq(buddies.id, id))
      .get();
  }
  app.get<Route>("/api/chats/:id/memory", async (req, res) => {
    if (!exists(req.params.id))
      return res.code(404).send({
        error: { code: "MEMORY", message: "Buddy no longer exists." },
      });
    return readMemory(db, req.params.id);
  });
  app.post<Route>("/api/chats/:id/memory", async (req, res) => {
    const id = req.params.id;
    const input = memoryEdit.safeParse(req.body);
    if (!exists(id) || !input.success)
      return res.code(400).send({
        error: { code: "MEMORY", message: "Invalid memory edit or buddy." },
      });
    const state = readMemory(db, id);
    const edit = input.data;
    if (state.revision !== edit.revision)
      return res.code(409).send({
        error: {
          code: "MEMORY",
          message: "Memory changed. Refresh and try again.",
        },
      });
    if (edit.action === "relationship") {
      state.relationship = edit.text;
      state.relationshipSources = [];
    } else if (edit.action === "clearSummary") {
      state.summary = "";
      state.summaryCursor = state.cursor;
      db.delete(episodes)
        .where(
          and(eq(episodes.buddyId, id), lte(episodes.turnId, state.cursor)),
        )
        .run();
    } else {
      const item = state.memories.find((m) => m.key === edit.key && !m.removed);
      if (!item)
        return res.code(404).send({
          error: { code: "MEMORY", message: "Memory no longer exists." },
        });
      item.ownerEdited = true;
      item.updatedAt = Date.now();
      if (edit.action === "remove") {
        item.removed = true;
        item.text = "Removed";
      } else item.text = edit.text;
    }
    state.revision++;
    save(db, id, state);
    return state;
  });
}
