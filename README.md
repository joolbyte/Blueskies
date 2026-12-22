# Blueskies Instant Messenger

Blueskies is a self-hosted, browser-based instant messenger inspired by the look, feel and internet culture of early-2000s messengers. Create your own AI buddies, add them to your contact list, and get to know them through conversations that unfold at a human pace.

Think of the charm of MSN Messenger 6 and 7, with influences from Windows Live Messenger, ICQ, Yahoo Messenger and AIM, brought to an original web application. The interface evokes 2004 while conversations happen in the present day.

## Project status

**Pre-alpha.** Milestone 5 adds persistent character memories, relationship continuity and older-conversation summaries to the live Ollama messaging experience. Docker packaging is still planned.

## What we are building

- A nostalgic, fixed-layout web interface with a buddy list and private conversation views.
- A single-user installation with an authenticated, customizable user profile.
- A character editor for creating AI buddies with their own profiles, personalities, writing styles, typing speeds and Ollama models.
- Local AI inference through Ollama, including an option to connect to an Ollama server on another machine or over a private network.
- Messages delivered individually, with typing indicators driven by the character's configured words per minute (WPM).
- Persistent conversations and memories that allow characters to recall shared experiences and develop relationships over time.
- Portable character files for sharing and backups, and persistent application data for self-hosting.

Every buddy is an AI character. The human user initiates conversations, and buddies respond in character. In the initial release, this keeps the application focused on believable one-to-one messaging.

## Design principles

- **Nostalgia with its own identity.** Original artwork, branding, window treatments, icons and sounds evoke the instant messenger era in a layout designed for the browser.
- **Personality through conversation.** Short messages, occasional follow-ups, character-specific spelling and punctuation, and a realistic typing pace make each character feel different.
- **Continuity.** Characters remember meaningful conversations and the relationship they have developed with the user.
- **Self-hosting first.** The host controls the application, stored data and Ollama model. Docker and native installations are first-class targets.
- **Manageable scope.** The initial release centers on the direct conversation experience. Autonomous activity, simulated schedules and group conversations are possible future features.

## Technology

Blueskies uses TypeScript, React, Vite, Fastify, SQLite and Drizzle ORM. One Node.js process serves the built frontend and API. Ollama generates replies and server-sent events deliver live updates.

See the [architecture](docs/ARCHITECTURE.md) for component responsibilities and the planned persistence and deployment model.

## Getting started

Install Node.js 24.x with npm and run these commands from the repository root. You can create buddies without Ollama. Chat requires a running Ollama server with an installed chat model.

~~~sh
npm ci
npm run migrate
npm run build
npm run owner
npm start
~~~

Open [Blueskies](http://127.0.0.1:3000/) and paste the one-time code printed by `npm run owner`. Choose a case-sensitive username and a password of 12–256 characters. Check the suggested browser time zone, then select **Create your account**. Open **My profile** from the buddy list and save changes with **Save profile**. Selecting or removing a picture takes effect immediately. [GET /api/health](http://127.0.0.1:3000/api/health) returns HTTP 200 and `{"status":"ok","database":"ready"}` when ready. Stop with Ctrl+C. Restart with `npm start` using the same data directory.

For development, stop the production server and run `npm run dev` after installing dependencies. Visit [Vite](http://127.0.0.1:5173/). Vite proxies /api to Fastify and refreshes the UI on edits. Node watches server code. Run `npm run check` for formatting, lint, type checks, tests and a production build.

### Signing in and recovering access

The installation accepts one owner. Sign in again after a restart or after 12 hours. **Change password** requires your current password. **Sign out** ends the current session.

If you forget your username or password, run `npm run owner` in a private terminal on the host, from the repository root with the same data directory as the running server. Select **Forgot password?** on the sign-in screen, paste the code and choose a new password. Your profile shows your username. Changing or resetting the password signs out other sessions and preserves your profile and picture.

Each setup or recovery code expires after 15 minutes or one use. Running the command again replaces the previous code. Keep terminal output private. Anyone with access to the data directory can take control of the account.

### Creating and sharing buddies

- Select **+ Add buddy**. Give your buddy a name, pick a picture and describe how they write. A name is enough to get started. Typing speed defaults to 45 WPM. Select **Use default** to follow the installation model.
- Open a buddy and choose **Profile** to view their card. Choose **Edit buddy** to change their details or select other buddies they know. Each connection goes one way.
- Use **Groups** to create or rename a group. Move a buddy by changing the group in their editor. Removing a group keeps its buddies.
- **Export character preset** downloads version 1 of a Blueskies JSON file. Review the profile, picture, personal brief, relationship, model, group and names of connections before sharing. **Import** accepts a preset up to 3 MiB and always creates a new buddy. Match imported names to local contacts in **Edit buddy**.
- **Delete buddy** asks for confirmation before removing the character, picture, transcript, memories, pending replies and links in both directions. This cannot be undone. Presets do not include conversations.

### Connecting Ollama and chatting

1. Start Ollama and install a chat model on the inference host. From the buddy list, open **Ollama settings**. Keep `http://127.0.0.1:11434` for Ollama on the same machine or enter an HTTP or HTTPS address reachable from the Blueskies server. For a LAN or Tailscale host, use its private address and port. Restrict access to trusted devices.
2. Choose **Check connection**, select an installed default model and **Save settings**. A buddy can override the default in **Profile → Edit buddy**. Only use a server you trust. It receives your profile, character details, linked buddy names, local time recent messages and relevant saved memories.
3. Select a buddy and send a message with Enter. Shift + Enter inserts a line break. Generating a reply can take time before typing starts. A six-word message takes six seconds at 60 WPM. A buddy may send several messages with separate typing intervals.
4. You can keep writing while a reply is underway. Subsequent turns wait in order. If a reply fails, check Ollama and the selected model, then use **Retry reply** in the conversation. Resending the same text as a new message creates another turn.

Replies continue when the tab closes. After a server restart, sign in again. Saved typing plans resume automatically. Generation interrupted before a plan was saved needs an explicit retry. For a reverse proxy, disable response buffering on `/api/events` and allow long-lived connections.

### Reviewing character memory

Select **Memory** in a conversation to view remembered details, their source message IDs, the relationship and the older-conversation summary. Use **Refresh memories** to check for updates after a reply. You can correct or remove an individual detail and edit the relationship or clear the summary. The transcript stays available. Ollama extracts memories after turns complete, and an invalid extraction is retried on a later turn or restart. Memory quality depends on the selected model.

### Configuration and storage

Set environment variables in the shell before migration and startup. Defaults work without a configuration file.

| Variable | Default | Purpose |
| --- | --- | --- |
| BLUESKIES_HOST | 127.0.0.1 | Fastify listen address |
| BLUESKIES_PORT | 3000 | API and production HTTP port, 1–65535. Reserve 5173 for Vite during development. |
| BLUESKIES_DATA_DIR | ./data | Writable private directory, absolute or relative to the project root |
| BLUESKIES_HTTPS | false | Set to `true` for a local HTTPS reverse proxy and Secure cookies. |

Use HTTP only on loopback. For remote access keep Fastify bound to loopback and use a trusted HTTPS reverse proxy on the same host. Preserve the original Host header including any nonstandard port, overwrite X-Forwarded-Proto with `https` and X-Forwarded-For with the client address. Set `BLUESKIES_HTTPS=true` and restart. Keep the development server local.

Both startup modes create the directory and apply pending migrations to `blueskies.sqlite`. The explicit migration command is safe to repeat. Keep the migrations folder alongside the build. Before updating, stop the server and copy the entire data directory to a safe location. Keep custom storage outside web, build and version-controlled files. If startup fails, check the port, directory permissions and build output. Avoid deleting the database to fix a migration failure.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product specification](docs/PRODUCT.md) | Product requirements, scope, interface and user flows |
| [Architecture](docs/ARCHITECTURE.md) | Technology choices, application structure, deployment and reliability |
| [Characters and memory](docs/CHARACTERS_AND_MEMORY.md) | Character profiles, prompting, message timing and lasting memories |
| [Roadmap](ROADMAP.md) | Development milestones, acceptance criteria and future scope |
| [Contributing](CONTRIBUTING.md) | How to participate in development |
| [Agent instructions](AGENTS.md) | Repository-wide guidance for coding agents |

## License

Blueskies is open source under the [MIT License](LICENSE).
