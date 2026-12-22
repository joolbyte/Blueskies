import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  healthPath,
  healthResponse,
  errorResponse,
  type Health,
} from "../../packages/shared/api.ts";
import "./style.css";

async function check(): Promise<Health | string> {
  try {
    const response = await fetch(healthPath, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const body: unknown = await response.json();
    if (response.ok) return healthResponse.parse(body);
    return errorResponse.parse(body).error.message;
  } catch {
    return "Make sure the Blueskies server is running, then try again.";
  }
}

function App() {
  const [result, setResult] = useState<Health | string | null>(null);
  useEffect(() => {
    check().then(setResult);
  }, []);
  const busy = result === null;
  const failed = typeof result === "string";
  return (
    <main>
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
      <section role="status" aria-live="polite">
        <h2 className={busy ? "busy" : failed ? "failed" : "online"}>
          {busy
            ? "Checking connection…"
            : failed
              ? "Connection failed"
              : "Connected"}
        </h2>
        <p>
          {busy
            ? "Contacting Blueskies…"
            : failed
              ? result
              : "Your server is online and the database is ready."}
        </p>
      </section>
      <footer>
        <span>Pre-alpha</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setResult(null);
            check().then(setResult);
          }}
        >
          {failed ? "Try again" : "Check again"}
        </button>
      </footer>
    </main>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
