import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import {
  buddyInput,
  directory,
  groupInput,
  preset,
  presetLimit,
} from "../../packages/shared/buddies.ts";
import { buddies, connections, groups } from "./schema.ts";
import type { DB } from "./credentials.ts";
import { normalizeAvatar } from "./avatar.ts";

function fail(res: FastifyReply, message: string, status = 400) {
  return res.code(status).send({ error: { code: "BUDDY_ERROR", message } });
}
function readDirectory(db: DB) {
  const links = new Map<string, string[]>();
  for (const { source, target } of db.select().from(connections).all()) {
    const list = links.get(source) ?? [];
    list.push(target);
    links.set(source, list);
  }
  const rows = db
    .select({
      id: buddies.id,
      character: buddies.character,
      groupId: buddies.groupId,
      unresolved: buddies.unresolved,
      hasAvatar: sql<boolean>`${buddies.avatar} is not null`.mapWith(Boolean),
    })
    .from(buddies)
    .all();
  return directory.parse({
    groups: db.select().from(groups).orderBy(groups.name).all(),
    buddies: rows
      .map((row) => ({ ...row, connections: links.get(row.id) ?? [] }))
      .sort((a, b) => a.character.name.localeCompare(b.character.name)),
  });
}
type Params = { Params: { id: string } };
export function buddyRoutes(
  app: FastifyInstance,
  db: DB,
  authorized: (req: FastifyRequest) => boolean,
  cancel: (buddyId: string) => void,
) {
  app.get("/api/buddies", async () => readDirectory(db));
  function saveGroup(input: unknown, res: FastifyReply, id?: string) {
    const parsed = groupInput.safeParse(input);
    if (!parsed.success)
      return fail(res, "Enter a group name of 1–48 characters.");
    const { name } = parsed.data;
    const existing = db
      .select()
      .from(groups)
      .where(eq(groups.name, name))
      .get();
    if (existing && existing.id !== id)
      return fail(res, "That group name is already in use.", 409);
    if (id) {
      if (
        !db.update(groups).set({ name }).where(eq(groups.id, id)).run().changes
      )
        return fail(res, "Group not found.", 404);
    } else db.insert(groups).values({ id: randomUUID(), name }).run();
    return readDirectory(db);
  }
  app.post("/api/groups", async (req, res) => saveGroup(req.body, res));
  app.put<Params>("/api/groups/:id", async (req, res) =>
    saveGroup(req.body, res, req.params.id),
  );
  app.delete<Params>("/api/groups/:id", async (req) => {
    db.delete(groups).where(eq(groups.id, req.params.id)).run();
    return readDirectory(db);
  });
  async function save(
    req: FastifyRequest,
    res: FastifyReply,
    mode: "create" | "edit" | "import",
    id: string = randomUUID(),
  ) {
    const result =
      mode === "import"
        ? preset.safeParse(req.body)
        : buddyInput.safeParse(req.body);
    if (!result.success) {
      const issue = result.error.issues[0];
      return fail(
        res,
        `Invalid ${issue.path.join(".") || "character file"}. ${issue.message}`,
      );
    }
    const data = result.data;
    let avatar: Buffer | null | undefined;
    if (data.avatar === null) avatar = null;
    else if (data.avatar !== undefined) {
      const [prefix, encoded] = data.avatar.split(",");
      try {
        const bytes = Buffer.from(encoded, "base64");
        if (bytes.toString("base64") !== encoded) throw Error();
        avatar = await normalizeAvatar(bytes, prefix.slice(5, -7));
      } catch {
        return fail(
          res,
          "Invalid picture. Choose a PNG or JPEG up to 2 MiB and 16 megapixels.",
        );
      }
    }
    if (!authorized(req)) return fail(res, "Please sign in again.", 401);
    const linked = "format" in data ? [] : data.connections;
    const unresolved = "format" in data ? data.connections : data.unresolved;
    if (linked.length + unresolved.length > 200)
      return fail(res, "Choose at most 200 connections.");
    const current = readDirectory(db);
    if (mode === "edit" && !current.buddies.some((b) => b.id === id))
      return fail(res, "Buddy not found.", 404);
    if (
      linked.some(
        (target) =>
          target === id || !current.buddies.some((b) => b.id === target),
      )
    )
      return fail(res, "Choose existing buddies other than this character.");
    if (
      "groupId" in data &&
      data.groupId &&
      !current.groups.some((g) => g.id === data.groupId)
    )
      return fail(res, "Choose an existing group.");
    db.transaction((tx) => {
      let groupId = "groupId" in data ? data.groupId : null;
      if ("group" in data && data.group) {
        const existing = current.groups.find((g) => g.name === data.group);
        groupId = existing?.id ?? randomUUID();
        if (!existing)
          tx.insert(groups).values({ id: groupId, name: data.group }).run();
      }
      const values = { groupId, character: data.character, unresolved, avatar };
      if (mode === "edit") {
        tx.update(buddies).set(values).where(eq(buddies.id, id)).run();
        tx.delete(connections).where(eq(connections.source, id)).run();
      } else
        tx.insert(buddies)
          .values({ ...values, id })
          .run();
      if (linked.length)
        tx.insert(connections)
          .values(linked.map((target) => ({ source: id, target })))
          .run();
    });
    return { id, directory: readDirectory(db) };
  }
  const options = { bodyLimit: presetLimit };
  app.post("/api/buddies", options, async (req, res) =>
    save(req, res, "create"),
  );
  app.post("/api/buddies/import", options, async (req, res) =>
    save(req, res, "import"),
  );
  app.put<Params>("/api/buddies/:id", options, async (req, res) =>
    save(req, res, "edit", req.params.id),
  );
  app.delete<Params>("/api/buddies/:id", async (req, res) => {
    if (!db.delete(buddies).where(eq(buddies.id, req.params.id)).run().changes)
      return fail(res, "Buddy not found.", 404);
    cancel(req.params.id);
    return readDirectory(db);
  });
  function find(id: string) {
    return db.select().from(buddies).where(eq(buddies.id, id)).get();
  }
  app.get<Params>("/api/buddies/:id/avatar", async (req, res) => {
    const avatar = find(req.params.id)?.avatar;
    return avatar
      ? res.type("image/png").send(avatar)
      : fail(res, "Picture not found.", 404);
  });
  app.get<Params>("/api/buddies/:id/preset", async (req, res) => {
    const row = find(req.params.id);
    if (!row) return fail(res, "Buddy not found.", 404);
    const all = readDirectory(db);
    const targets = all.buddies.find((b) => b.id === row.id)?.connections ?? [];
    res.header(
      "Content-Disposition",
      'attachment; filename="blueskies-character.json"',
    );
    return preset.parse({
      format: "blueskies-character",
      version: 1,
      character: row.character,
      group: all.groups.find((g) => g.id === row.groupId)?.name ?? null,
      connections: [
        ...all.buddies
          .filter((b) => targets.includes(b.id))
          .map((b) => b.character.name),
        ...row.unresolved,
      ],
      avatar: row.avatar
        ? `data:image/png;base64,${row.avatar.toString("base64")}`
        : null,
    });
  });
}
