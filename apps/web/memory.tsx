import { useEffect, useEffectEvent, useState } from "react";
import { memoryState, type MemoryState } from "../../packages/shared/memory.ts";
import { api } from "./chat.tsx";

export function MemoryPanel({
  buddyId,
  expired,
}: {
  buddyId: string;
  expired: () => void;
}) {
  const [state, setState] = useState<MemoryState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [relationship, setRelationship] = useState("");
  const path = `chats/${buddyId}/memory`;
  function install(next: MemoryState) {
    setState(next);
    setDrafts(Object.fromEntries(next.memories.map((m) => [m.key, m.text])));
    setRelationship(next.relationship);
  }
  async function run(body?: object) {
    setBusy(true);
    setError("");
    try {
      install(memoryState.parse(await api(path, expired, body)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load memory.");
    } finally {
      setBusy(false);
    }
  }
  const load = useEffectEvent(() => run());
  useEffect(() => {
    void load();
  }, []);
  const edit = (body: object) => run({ ...body, revision: state?.revision });
  return (
    <section aria-label="Character memory">
      <h3>Memory</h3>
      <button type="button" disabled={busy} onClick={() => run()}>
        Refresh memories
      </button>
      {error && <p role="alert">{error}</p>}
      {state && (
        <fieldset disabled={busy}>
          <label>
            Relationship
            <textarea
              value={relationship}
              maxLength={1000}
              onChange={(e) => setRelationship(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => edit({ action: "relationship", text: relationship })}
          >
            Save relationship
          </button>
          <h4>Earlier conversation summary</h4>
          <p>{state.summary || "No older conversation summarized yet."}</p>
          <button
            type="button"
            onClick={() => edit({ action: "clearSummary" })}
          >
            Clear summary
          </button>
          <h4>Remembered details</h4>
          {!state.memories.some((m) => !m.removed) && (
            <p>No saved details yet.</p>
          )}
          {state.memories
            .filter((m) => !m.removed)
            .map((m) => (
              <div key={m.key}>
                <label>
                  {m.kind} · {m.key}
                  <textarea
                    value={drafts[m.key] ?? m.text}
                    maxLength={500}
                    onChange={(e) =>
                      setDrafts({ ...drafts, [m.key]: e.target.value })
                    }
                  />
                </label>
                <small>Source message IDs {m.sourceIds.join(", ")}</small>
                <div className="toolbar">
                  <button
                    type="button"
                    disabled={!drafts[m.key]?.trim()}
                    onClick={() =>
                      edit({
                        action: "correct",
                        key: m.key,
                        text: drafts[m.key],
                      })
                    }
                  >
                    Save correction
                  </button>
                  <button
                    type="button"
                    onClick={() => edit({ action: "remove", key: m.key })}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
        </fieldset>
      )}
    </section>
  );
}
