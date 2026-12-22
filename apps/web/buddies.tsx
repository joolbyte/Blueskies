import { Chat, Ollama, useLive } from "./chat.tsx";
import type { Profile } from "../../packages/shared/api.ts";
import { Editor, editData, fields } from "./editor.tsx";
import { useEffect, useEffectEvent, useState, type FormEvent } from "react";
import { z } from "zod";
import { errorResponse } from "../../packages/shared/api.ts";
import {
  directory,
  presetLimit,
  type Directory,
  type Buddy,
} from "../../packages/shared/buddies.ts";
import "./buddies.css";

const saved = z.strictObject({ directory, id: z.uuid() });
function Portrait({ buddy, revision }: { buddy: Buddy; revision: number }) {
  return buddy.hasAvatar ? (
    <img alt="" src={`/api/buddies/${buddy.id}/avatar?v=${revision}`} />
  ) : (
    <span className="portrait" aria-hidden="true">
      {Array.from(buddy.character.name)[0]}
    </span>
  );
}
type Page =
  | "chat"
  | "settings"
  | "list"
  | "card"
  | "edit"
  | "groups"
  | "import"
  | "delete";
export function Buddies({
  expired,
  profile,
}: {
  expired: () => void;
  profile?: Profile;
}) {
  const [all, setAll] = useState<Directory>();
  const [page, setPage] = useState<Page>("list");
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const buddy = all?.buddies.find((b) => b.id === selected);
  const path = `buddies/${selected}`;
  const live = useLive(page === "chat" ? selected : "", expired, () => {
    if (page === "list" || page === "chat") void run("buddies");
  });
  function go(next: Page, id = selected) {
    if (next === "chat") sessionStorage.setItem("openBuddy", id);
    else sessionStorage.removeItem("openBuddy");
    setPage(next);
    select(id);
    setError("");
    window.scrollTo(0, 0);
  }
  async function run(
    url: string,
    method = "GET",
    form?: FormData,
    restore = false,
  ) {
    setBusy(true);
    setError("");
    try {
      let body: string | undefined;
      if (form && url === "buddies/import") {
        const file = form.get("preset");
        if (!(file instanceof File) || file.size > presetLimit)
          throw Error("Choose a character JSON file up to 3 MiB.");
        body = await file.text();
        try {
          JSON.parse(body);
        } catch {
          throw Error(
            "Cannot read this JSON file. Choose a Blueskies character preset.",
          );
        }
      } else if (form)
        body = JSON.stringify(
          url.startsWith("groups")
            ? { name: form.get("name") }
            : await editData(form),
        );
      const response = await fetch(`/api/${url}`, {
        method,
        headers: {
          "X-Blueskies": "1",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body,
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 401) {
        expired();
        return;
      }
      const json = await response.json();
      if (!response.ok) throw Error(errorResponse.parse(json).error.message);
      if (
        method !== "GET" &&
        method !== "DELETE" &&
        url.startsWith("buddies")
      ) {
        const result = saved.parse(json);
        setAll(result.directory);
        refresh((v) => v + 1);
        go("card", result.id);
      } else {
        const result = directory.parse(json);
        setAll(result);
        const open = restore && sessionStorage.getItem("openBuddy");
        if (open && result.buddies.some((b) => b.id === open)) {
          go("chat", open);
          return true;
        }
        go(url.startsWith("groups") ? "groups" : "list", "");
      }
      return true;
    } catch (e) {
      setError(
        e instanceof Error &&
          !(e instanceof TypeError || e instanceof z.ZodError)
          ? e.message
          : "Could not load buddy data. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const load = useEffectEvent(() => run("buddies", "GET", undefined, true));
  useEffect(() => {
    void load();
  }, []);
  function submit(url: string, method: string) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = new FormData(form);
      void run(url, method, data).then((success) => {
        if (url === "groups" && success) form.reset();
      });
    };
  }
  const back = (
    <button type="button" className="link" onClick={() => go("list", "")}>
      ‹ Buddy list
    </button>
  );
  const c = buddy?.character;
  return (
    <fieldset disabled={busy} className="directory">
      {page !== "list" && back}
      {live.offline && <p role="status">Reconnecting to live updates…</p>}
      {live.error && (
        <p role="alert">
          {live.error}{" "}
          <button type="button" onClick={live.reload}>
            Refresh
          </button>
        </p>
      )}
      {page === "settings" && <Ollama expired={expired} />}
      {page === "chat" && buddy && profile && (
        <Chat
          key={buddy.id}
          buddy={buddy}
          profile={profile}
          chat={live.chat}
          reload={live.reload}
          expired={expired}
          openSettings={() => go("settings")}
          openProfile={() => go("card")}
        />
      )}
      {!all ? (
        busy ? (
          "Loading buddies…"
        ) : (
          <button type="button" onClick={() => run("buddies")}>
            Try again
          </button>
        )
      ) : (
        <>
          {page === "list" && (
            <>
              <div className="toolbar">
                <h2>My buddies ({all.buddies.length})</h2>
                <button
                  type="button"
                  className="link"
                  onClick={() => go("settings")}
                >
                  Ollama settings
                </button>
              </div>
              <div className="toolbar">
                <button type="button" onClick={() => go("edit", "")}>
                  + Add buddy
                </button>
                <button type="button" onClick={() => go("groups")}>
                  Groups
                </button>
                <button type="button" onClick={() => go("import")}>
                  Import
                </button>
              </div>
              {!all.buddies.length && (
                <div className="empty">
                  <strong>Your buddy list is empty</strong>
                  <p>
                    Add a buddy to give them a name, a personality and a way of
                    writing.
                  </p>
                </div>
              )}
              {[...all.groups, { name: "Ungrouped", id: null }].map((g) => {
                const members = all.buddies.filter((b) => b.groupId === g.id);
                return members.length ? (
                  <details open key={g.id ?? "none"}>
                    <summary>
                      {g.name} ({members.length})
                    </summary>
                    {members.map((b) => (
                      <button
                        type="button"
                        key={b.id}
                        className="contact"
                        onClick={() => go("chat", b.id)}
                      >
                        <Portrait buddy={b} revision={revision} />
                        <span>
                          <strong>{b.character.name}</strong>{" "}
                          {!!live.counts[b.id] && (
                            <span className="badge">
                              {live.counts[b.id]} unread
                            </span>
                          )}{" "}
                          <small data-presence={b.character.status}>
                            {b.character.status}
                          </small>
                          <em>{b.character.personalMessage}</em>
                        </span>
                      </button>
                    ))}
                  </details>
                ) : null;
              })}
            </>
          )}
          {page === "groups" && (
            <>
              <h2>Contact groups</h2>
              <form className="toolbar" onSubmit={submit("groups", "POST")}>
                <label>
                  New group
                  <input name="name" required maxLength={48} />
                </label>
                <button type="submit">Create</button>
              </form>
              <p>
                Move buddies by editing their profiles. Removing a group leaves
                its buddies ungrouped.
              </p>
              {all.groups.map((g) => (
                <form
                  key={g.id}
                  className="toolbar"
                  onSubmit={submit(`groups/${g.id}`, "PUT")}
                >
                  <label>
                    Group name
                    <input
                      name="name"
                      defaultValue={g.name}
                      maxLength={48}
                      required
                    />
                  </label>
                  <button type="submit">Rename</button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Remove “${g.name}” and keep its buddies?`))
                        void run(`groups/${g.id}`, "DELETE");
                    }}
                  >
                    Remove
                  </button>
                </form>
              ))}
            </>
          )}
          {page === "import" && (
            <form onSubmit={submit("buddies/import", "POST")}>
              <h2>Import a buddy</h2>
              <p>
                Import creates a new buddy. You can link their connections after
                import.
              </p>
              <label>
                Character preset (.json)
                <input
                  required
                  name="preset"
                  type="file"
                  accept=".json,application/json"
                />
              </label>
              <div className="actions">
                <button type="submit">Import buddy</button>
              </div>
            </form>
          )}
          {page === "edit" && (
            <form
              onSubmit={submit(
                buddy ? path : "buddies",
                buddy ? "PUT" : "POST",
              )}
            >
              <h2>{buddy ? "Edit buddy" : "New buddy"}</h2>
              <Editor all={all} buddy={buddy} expired={expired} />
              <div className="actions">
                <button
                  type="button"
                  onClick={() => go(buddy ? "card" : "list")}
                >
                  Cancel
                </button>
                <button type="submit">Save buddy</button>
              </div>
            </form>
          )}
          {page === "card" && buddy && c && (
            <>
              <div className="identity">
                <Portrait buddy={buddy} revision={revision} />
                <div>
                  <strong>{c.name}</strong> · {c.status}
                  <p>{c.personalMessage}</p>
                </div>
              </div>
              <div className="toolbar">
                <button type="button" onClick={() => go("chat")}>
                  Chat
                </button>
                <button type="button" onClick={() => go("edit")}>
                  Edit buddy
                </button>
                <button type="button" onClick={() => go("delete")}>
                  Delete buddy
                </button>
              </div>
              <dl>
                {[
                  [
                    "Group",
                    all.groups.find((g) => g.id === buddy.groupId)?.name ??
                      "Ungrouped",
                  ],
                  ["Age", c.age],
                  ["Birthday", c.birthday],
                  ["Typing speed", `${c.wpm} WPM`],
                  [
                    "Knows",
                    all.buddies
                      .filter((b) => buddy.connections.includes(b.id))
                      .map((b) => b.character.name)
                      .join(", "),
                  ],
                  ["Unlinked names", buddy.unresolved.join(", ")],
                  ...fields
                    .filter(
                      ([key]) => key !== "name" && key !== "personalMessage",
                    )
                    .map(([key, label]) => [
                      label,
                      c[key] || (key === "model" ? "Installation default" : ""),
                    ]),
                ].map(([label, value]) =>
                  value !== null && value !== "" ? (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <h3>Share a preset</h3>
              <p>
                The file includes this profile, picture, brief, relationship,
                group, model and connection names. Review private details before
                sharing.
              </p>
              <a href={`/api/${path}/preset`} download>
                Export character preset
              </a>
            </>
          )}
          {page === "delete" && c && (
            <>
              <h2 className="failed">Delete {c.name}?</h2>
              <p>
                This permanently removes their profile, picture, conversation
                history, pending replies and links to other buddies. Other
                buddies and groups stay.
              </p>
              <div className="actions">
                <button type="button" onClick={() => go("card")}>
                  Cancel
                </button>
                <button type="button" onClick={() => run(path, "DELETE")}>
                  Delete permanently
                </button>
              </div>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
