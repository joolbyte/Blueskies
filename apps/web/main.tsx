import { Buddies } from "./buddies.tsx";
import { useState, useEffectEvent, useEffect, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  account,
  sessionState,
  errorResponse,
  statuses,
  avatarLimit,
  type SessionState,
  type Profile,
} from "../../packages/shared/api.ts";
import "./style.css";

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function Zone({ value = localZone }: { value?: string }) {
  return (
    <label>
      Time zone
      <input required name="timezone" list="zones" defaultValue={value} />
      <datalist id="zones">
        {["UTC", ...Intl.supportedValuesOf("timeZone")].map((zone) => (
          <option value={zone} key={zone} />
        ))}
      </datalist>
    </label>
  );
}
function ProfileFields({ profile: p }: { profile: Profile }) {
  return (
    <>
      <div className="pair">
        <label>
          Display name
          <input
            name="displayName"
            required
            maxLength={64}
            defaultValue={p.displayName}
          />
        </label>
        <label>
          Status
          <select name="status" defaultValue={p.status}>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Personal message
        <input
          name="personalMessage"
          maxLength={160}
          defaultValue={p.personalMessage}
        />
      </label>
      <div className="pair">
        <label>
          Birthday
          <input type="date" name="birthday" defaultValue={p.birthday} />
        </label>
        <label>
          Pronouns
          <input name="pronouns" maxLength={60} defaultValue={p.pronouns} />
        </label>
        <label>
          Location
          <input name="location" maxLength={100} defaultValue={p.location} />
        </label>
        <Zone value={p.timezone} />
      </div>
      <label>
        Biography
        <textarea
          name="biography"
          rows={3}
          maxLength={1500}
          defaultValue={p.biography}
        />
      </label>
    </>
  );
}
type Screen =
  "buddies" | "login" | "setup" | "recover" | "profile" | "password";
const titles = {
  buddies: "My buddies",
  login: "Sign in",
  setup: "Create your account",
  recover: "Reset password",
  profile: "My profile",
  password: "Change password",
};
function App() {
  const [state, setState] = useState<SessionState>();
  const [screen, setScreen] = useState<Screen>("login");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const user = state?.account;
  function show(page: Screen) {
    setScreen(page);
    setError("");
    setNotice("");
  }
  async function request(
    path: string,
    method = "GET",
    payload?: File | Record<string, FormDataEntryValue>,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const file = payload instanceof File;
      if (
        file &&
        (!["image/png", "image/jpeg"].includes(payload.type) ||
          payload.size > avatarLimit)
      ) {
        setError("Choose a PNG or JPEG up to 2 MiB.");
        return;
      }
      const response = await fetch(`/api/${path}`, {
        method,
        headers: {
          "X-Blueskies": "1",
          ...(payload
            ? { "Content-Type": file ? payload.type : "application/json" }
            : {}),
        },
        body: file ? payload : JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        if (response.status === 401) {
          setState({ configured: true, account: null });
          show("login");
        }
        setError(errorResponse.parse(await response.json()).error.message);
        return;
      }
      if (path === "session") {
        const data = sessionState.parse(await response.json());
        setState(data);
        show(data.account ? "buddies" : data.configured ? "login" : "setup");
      } else if (path === "logout") {
        setState({ configured: true, account: null });
        show("login");
        setNotice("Signed out.");
      } else {
        const data = account.parse(await response.json());
        setState({ configured: true, account: data });
        show(
          path === "login" || path === "setup" || path === "recover"
            ? "buddies"
            : "profile",
        );
        if (path === "avatar") setRevision((v) => v + 1);
        if (path === "profile" || path === "avatar")
          setNotice("Changes saved.");
        if (path === "password" || path === "recover")
          setNotice("Password updated.");
      }
    } catch {
      setError(
        "Could not reach Blueskies. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const loadSession = useEffectEvent(() => request("session"));
  useEffect(() => {
    void loadSession();
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    void request(screen, screen === "profile" ? "PUT" : "POST", fields);
  }
  const signingIn = screen === "login";
  const editing = screen === "profile";
  const needsCode = screen === "setup" || screen === "recover";
  return (
    <main className={user ? "signed" : ""}>
      <header>
        <svg viewBox="0 0 140 95" width="124" aria-hidden="true">
          <defs>
            <linearGradient id="paper" x2="0" y2="1">
              <stop stopColor="white" />
              <stop offset="1" stopColor="#a9ddff" />
            </linearGradient>
          </defs>
          <g
            transform="rotate(-12 70 48)"
            strokeLinejoin="round"
            strokeWidth="2.5"
            stroke="#2461ac"
            fill="url(#paper)"
          >
            <path d="M49 34Q21 32 5 16Q6 34 19 39L13 39Q16 51 29 54L23 55Q27 65 49 64M92 34Q119 32 135 16Q134 34 121 39L127 39Q124 51 111 54L117 55Q113 65 92 64" />
            <rect x="36" y="27" width="69" height="51" rx="6" />
            <path
              d="M38 75L70 46L103 75M38 30L66 54Q70 58 75 54L103 30"
              fill="white"
            />
          </g>
          <path
            fill="#ffdc43"
            stroke="#cd7d0a"
            strokeWidth="2"
            strokeLinejoin="round"
            d="M100 7L105 18L118 19L108 28L111 40L100 33L89 40L92 28L82 19L95 18Z"
          />
        </svg>
        <h1>
          Blueskies<span>Instant Messenger</span>
        </h1>
      </header>
      <section>
        {!state ? (
          <>
            <h2 className="busy">Connecting…</h2>
            {error && (
              <button type="button" onClick={() => request("session")}>
                Try again
              </button>
            )}
          </>
        ) : (
          <>
            {user && (
              <div className="identity">
                {user.hasAvatar ? (
                  <img src={`/api/avatar?v=${revision}`} alt="My avatar" />
                ) : (
                  <span className="portrait" aria-hidden="true">
                    {user.profile.displayName.slice(0, 1)}
                  </span>
                )}
                <div>
                  <strong>{user.profile.displayName}</strong> ·{" "}
                  {user.profile.status}
                  <br />@{user.username}
                  {user.profile.personalMessage && (
                    <p>{user.profile.personalMessage}</p>
                  )}
                </div>
              </div>
            )}
            {screen === "buddies" ? (
              <Buddies
                profile={user?.profile}
                expired={() => {
                  setState({ configured: true, account: null });
                  show("login");
                  setError("Please sign in again.");
                }}
              />
            ) : (
              <>
                <h2>{titles[screen]}</h2>
                {editing && user && (
                  <div className="picture">
                    <label>
                      Display picture · PNG or JPEG, up to 2 MiB
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        disabled={busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void request("avatar", "PUT", file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {user.hasAvatar && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => request("avatar", "DELETE")}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
                <form key={screen} onSubmit={submit}>
                  <fieldset disabled={busy}>
                    {editing && user ? (
                      <ProfileFields profile={user.profile} />
                    ) : (
                      <>
                        {needsCode && (
                          <>
                            <p>
                              Run <code>npm run owner</code> on the host, then
                              paste the one-time code below.
                            </p>
                            <label>
                              Owner code
                              <input
                                name="code"
                                required
                                type="password"
                                autoComplete="one-time-code"
                              />
                            </label>
                          </>
                        )}
                        {(signingIn || screen === "setup") && (
                          <label>
                            Username
                            <input
                              name="username"
                              required
                              autoComplete="username"
                              maxLength={40}
                            />
                          </label>
                        )}
                        {screen === "password" && (
                          <label>
                            Current password
                            <input
                              name="current"
                              type="password"
                              required
                              autoComplete="current-password"
                            />
                          </label>
                        )}
                        <label>
                          {signingIn
                            ? "Password"
                            : "New password (at least 12 characters)"}
                          <input
                            name="password"
                            type="password"
                            required
                            minLength={signingIn ? 1 : 12}
                            maxLength={256}
                            autoComplete={
                              signingIn ? "current-password" : "new-password"
                            }
                          />
                        </label>
                        {screen === "setup" && <Zone />}
                      </>
                    )}
                    <div className="actions">
                      {signingIn && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => show("recover")}
                        >
                          Forgot password?
                        </button>
                      )}
                      {screen === "recover" && (
                        <button type="button" onClick={() => show("login")}>
                          Back
                        </button>
                      )}
                      {screen === "password" && (
                        <button type="button" onClick={() => show("profile")}>
                          Cancel
                        </button>
                      )}
                      <button type="submit">
                        {busy
                          ? "Please wait…"
                          : editing
                            ? "Save profile"
                            : titles[screen]}
                      </button>
                    </div>
                  </fieldset>
                </form>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <p role="status">{notice}</p>
      </section>
      <footer>
        {user ? (
          <>
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => show(screen === "buddies" ? "profile" : "buddies")}
            >
              {screen === "buddies" ? "My profile" : "Buddy list"}
            </button>
            {editing && (
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => show("password")}
              >
                Change password
              </button>
            )}
            <button
              disabled={busy}
              type="button"
              onClick={() => request("logout", "POST")}
            >
              Sign out
            </button>
          </>
        ) : (
          <span>Blueskies Instant Messenger · Pre-alpha</span>
        )}
      </footer>
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
