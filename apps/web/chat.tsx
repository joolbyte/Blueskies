import { MemoryPanel } from "./memory.tsx";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { errorResponse } from "../../packages/shared/api.ts";
import {
  settings,
  modelList,
  transcript,
  event,
  unread,
  message,
  type Transcript,
} from "../../packages/shared/chat.ts";
import type { Buddy } from "../../packages/shared/buddies.ts";
import type { Profile } from "../../packages/shared/api.ts";
import "./chat.css";

export async function api(
  path: string,
  expired: () => void,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body
        ? { "X-Blueskies": "1", "Content-Type": "application/json" }
        : {},
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw Error("Connection lost. Try again.");
  }
  if (response.status === 401) expired();
  const data: unknown = await response.json();
  if (!response.ok) throw Error(errorResponse.parse(data).error.message);
  return data;
}
function reason(e: unknown) {
  return e instanceof Error ? e.message : "Unable to connect.";
}
type Access = { expired: () => void };
export function Ollama({ expired }: Access) {
  const [url, address] = useState("");
  const [model, choose] = useState("");
  const [models, list] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  const [notice, inform] = useState("");
  async function run(action: "load" | "check" | "save") {
    setBusy(true);
    fail("");
    inform("");
    try {
      let target = url;
      if (action === "save") {
        const saved = settings.parse(
          await api("ollama", expired, { url, model }, "PUT"),
        );
        address(saved.url);
        inform("Settings saved.");
        return;
      }
      if (action === "load") {
        const saved = settings.parse(await api("ollama", expired));
        address(saved.url);
        choose(saved.model);
        target = saved.url;
      }
      const names = modelList.parse(
        await api("ollama/check", expired, { url: target }),
      );
      list(names);
      inform(
        names.length
          ? `Connected · ${names.length} installed`
          : "Connected. Install a model in Ollama, then check again.",
      );
    } catch (e) {
      fail(reason(e));
    } finally {
      setBusy(false);
    }
  }
  const load = useEffectEvent(() => run("load"));
  useEffect(() => {
    void load();
  }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run("save");
      }}
    >
      <h2>Ollama settings</h2>
      <p>
        Use an Ollama server you trust. It receives your profile, buddy details
        and recent messages.
      </p>
      <fieldset disabled={busy}>
        <label>
          Server address
          <input
            required
            type="url"
            value={url}
            onChange={(e) => {
              address(e.target.value);
              list([]);
              inform("");
              fail("");
            }}
          />
        </label>
        <div className="toolbar">
          <button type="button" onClick={() => run("check")}>
            Check connection
          </button>
        </div>
        <label>
          Default model
          <select
            value={model}
            onChange={(e) => {
              choose(e.target.value);
              inform("");
            }}
          >
            <option value="">Choose per buddy</option>
            {model && !models.includes(model) && (
              <option value={model}>{model} (unavailable)</option>
            )}
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <div className="actions">
          <button type="submit">Save settings</button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? "Checking Ollama…" : notice}</p>
    </form>
  );
}
export function ModelPicker({ value, expired }: Access & { value?: string }) {
  const [names, setNames] = useState<string[]>([]);
  const [hint, setHint] = useState("Loading models…");
  const load = useEffectEvent(async () => {
    try {
      const { url, model } = settings.parse(await api("ollama", expired));
      const models = modelList.parse(
        await api("ollama/check", expired, { url }),
      );
      setNames(models);
      setHint(
        value && !models.includes(value)
          ? "Saved model unavailable. Choose another or use the default."
          : `Default model · ${model || "not set"}`,
      );
    } catch {
      setHint("Cannot list models. Check Ollama settings.");
    }
  });
  useEffect(() => {
    void load();
  }, []);
  return (
    <label>
      Ollama model
      <select name="model" defaultValue={value || ""}>
        <option value="">Use default</option>
        {value && <option value={value}>{value}</option>}
        {names
          .filter((n) => n !== value)
          .map((n) => (
            <option key={n}>{n}</option>
          ))}
      </select>
      <small>{hint}</small>
    </label>
  );
}
export function useLive(id: string, expired: () => void, deleted: () => void) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [data, setData] = useState<{ id: string; chat: Transcript }>();
  const [offline, setOffline] = useState(false);
  const [error, fail] = useState("");
  const revision = useRef(0);
  const sync = useEffectEvent(async () => {
    const n = ++revision.current;
    try {
      const [totals, snapshot] = await Promise.all([
        api("unread", expired),
        id ? api(`chats/${id}`, expired) : undefined,
      ]);
      if (n !== revision.current) return;
      const counts = unread.parse(totals);
      setCounts(counts);
      if (id) {
        const chat = transcript.parse(snapshot);
        setData({ id, chat });
        const last = chat.messages.at(-1);
        if (last && document.visibilityState === "visible" && counts[id]) {
          await api(`chats/${id}/read`, expired, { id: last.id });
        }
      }
      if (n === revision.current) fail("");
    } catch (e) {
      if (n === revision.current) fail(reason(e));
    }
  });
  const onEvent = useEffectEvent((raw: string) => {
    try {
      const update = event.parse(JSON.parse(raw));
      if (update.type === "deleted") deleted();
      if (
        (update.buddyId === id && update.type !== "typing.stopped") ||
        update.type === "read" ||
        update.type === "message.delivered" ||
        update.type === "deleted"
      )
        void sync();
    } catch {
      void sync();
    }
  });
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onopen = () => {
      setOffline(false);
      void sync();
    };
    source.onmessage = (e) => onEvent(e.data);
    source.onerror = () => {
      setOffline(true);
      void sync();
    };
    const restore = () => {
      if (document.visibilityState === "visible") void sync();
    };
    window.addEventListener("online", restore);
    document.addEventListener("visibilitychange", restore);
    const interval = setInterval(() => {
      if (source.readyState !== EventSource.OPEN) void sync();
    }, 4000);
    return () => {
      source.close();
      clearInterval(interval);
      window.removeEventListener("online", restore);
      document.removeEventListener("visibilitychange", restore);
      revision.current++;
    };
  }, []);
  useEffect(() => {
    if (!id) setData(undefined);
    void sync();
  }, [id]);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (refresh) void sync();
  }, [refresh]);
  return {
    counts,
    chat: data?.id === id ? data.chat : undefined,
    offline,
    error,
    reload: () => setRefresh((n) => n + 1),
  };
}
function key() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const data = crypto.getRandomValues(new Uint8Array(16));
  data[6] = (data[6] & 15) | 64;
  data[8] = (data[8] & 63) | 128;
  return Array.from(
    data,
    (b, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"),
  ).join("");
}
export function Chat({
  buddy,
  profile,
  chat,
  expired,
  reload,
  openProfile,
  openSettings,
}: Access & {
  buddy: Buddy;
  profile: Profile;
  chat?: Transcript;
  reload: () => void;
  openProfile: () => void;
  openSettings: () => void;
}) {
  const [draft, write] = useState("");
  const [showMemory, setShowMemory] = useState(false);
  const [error, fail] = useState("");
  const [busy, sending] = useState(false);
  const pending = useRef<{ key: string; text: string } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = chat?.messages.at(-1)?.id;
  useEffect(() => {
    if (latest && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [latest]);
  const path = `chats/${buddy.id}`;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    if (pending.current?.text !== draft)
      pending.current = { key: key(), text: draft };
    sending(true);
    fail("");
    try {
      message.parse(await api(path, expired, pending.current));
      pending.current = null;
      write("");
      reload();
    } catch (e) {
      fail(reason(e));
    } finally {
      sending(false);
      input.current?.focus();
    }
  }
  const active = chat?.active;
  async function retry() {
    if (!active) return;
    sending(true);
    fail("");
    try {
      await api(`${path}/retry`, expired, { id: active.id });
    } catch (e) {
      fail(reason(e));
    } finally {
      sending(false);
      reload();
    }
  }
  const name = buddy.character.name;
  const clock = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: profile.timezone,
  });
  return (
    <>
      <div className="conversation-head">
        {buddy.hasAvatar && (
          <img src={`/api/buddies/${buddy.id}/avatar`} alt="" />
        )}
        <div>
          <h2>{name}</h2>
          <small>
            {buddy.character.status}
            {buddy.character.personalMessage &&
              ` · ${buddy.character.personalMessage}`}
          </small>
        </div>
        <button type="button" onClick={openProfile}>
          Profile
        </button>
        <button
          type="button"
          aria-expanded={showMemory}
          onClick={() => setShowMemory(!showMemory)}
        >
          Memory
        </button>
      </div>
      {showMemory && (
        <MemoryPanel key={buddy.id} buddyId={buddy.id} expired={expired} />
      )}
      <div
        className="history"
        ref={log}
        role="log"
        aria-label="Conversation"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users need to scroll the transcript.
        tabIndex={0}
      >
        {!chat ? (
          "Loading conversation…"
        ) : !chat.messages.length ? (
          <p>Say hello to {name}!</p>
        ) : (
          chat.messages.map((m) => (
            <article key={m.id} data-role={m.role}>
              <strong>{m.role === "user" ? profile.displayName : name}</strong>{" "}
              <time dateTime={new Date(m.at).toISOString()}>
                {clock.format(m.at)}
              </time>
              <div>{m.text}</div>
            </article>
          ))
        )}
      </div>
      <div className="typing" role="status">
        {active?.state === "typing"
          ? `${name} is typing…`
          : active?.state === "generating"
            ? "Waiting for a reply…"
            : active?.state === "queued"
              ? "Message queued"
              : ""}
        {!!chat?.queued && ` · ${chat.queued} queued`}
      </div>
      {active?.state === "failed" && (
        <>
          <p role="alert">{active.error}</p>
          <div className="toolbar">
            <button type="button" disabled={busy} onClick={retry}>
              Retry reply
            </button>
            <button type="button" onClick={openSettings}>
              Ollama settings
            </button>
          </div>
        </>
      )}
      <form onSubmit={submit} className="composer">
        <textarea
          aria-label="Message"
          ref={input}
          placeholder="Type a message"
          rows={3}
          maxLength={4000}
          readOnly={busy}
          value={draft}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" disabled={!draft.trim() || busy || !chat}>
          Send
        </button>
      </form>
      <small>Enter sends · Shift + Enter starts a new line</small>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
