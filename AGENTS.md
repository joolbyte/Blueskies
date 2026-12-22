# AGENTS.md

## Project purpose

Blueskies Instant Messenger is an open-source, self-hosted, browser-based instant messenger with an original early-2000s IM identity. MSN Messenger 6 and 7 are the primary design inspiration. Every buddy is an AI character powered by Ollama, and the installation has one real human owner.

The primary quality bar is believable one-to-one conversation through character-specific writing, precise WPM-based typing, individual follow-up messages and lasting memory. The application's date and time are contemporary.

## Read before making changes

- [README.md](README.md) for the project status and overview.
- [ROADMAP.md](ROADMAP.md) for milestones, acceptance criteria and deferred work.
- [docs/PRODUCT.md](docs/PRODUCT.md) for required experience and features.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the planned application boundaries, reliability and deployment model.
- [docs/CHARACTERS_AND_MEMORY.md](docs/CHARACTERS_AND_MEMORY.md) for detailed conversation and memory behavior.
- [CONTRIBUTING.md](CONTRIBUTING.md) for contributor workflow.

Inspect the actual repository, existing implementation and any more specific instructions before editing. The repository starts with documentation only. Use the currently available commands and dependencies when the implementation arrives; the planning documents are not evidence that a tool, script, API or feature already exists.

## Product boundaries

- Maintain the fixed, browser-native application layout and original design identity inspired by classic messengers.
- Support one authenticated human owner and direct conversations with AI characters.
- Owner-initiated conversations may contain several consecutive character replies. Independent conversation initiation, simulated schedules or personal lives, group chats and multi-human accounts are deferred from v1.
- Ollama is the v1 inference integration. Allow the owner to configure an address on the host, LAN or a private network such as Tailscale, and select any available model per character or through the default.
- Model selection is the primary inference control. Defer external providers and advanced inference parameter panels until the roadmap explicitly includes them.
- Design for both native Node.js and Docker installation with the same application code and durable on-host storage.

## Technology direction

- TypeScript, React and Vite for the frontend.
- Node.js and Fastify for the backend.
- SQLite and Drizzle ORM for persistent data and migrations.
- Server-sent events for typing updates and message delivery, with the HTTP API providing authoritative snapshots and recovery.
- A single application process in production serves the API and built frontend. Keep the deployment and development setup small.

Use existing project conventions and dependencies. Introduce a dependency or architectural layer where it solves a clear problem. Keep the technology plan and implementation synchronized when an authorized decision changes it.

## Conversation and memory invariants

- Validate all character fields and model responses. Preserve the owner's freely written character brief alongside the structured traits.
- Calculate the actual typing wait from generated content and configured WPM. Model generation time, message-to-message pauses and the typing interval are distinct.
- Preserve the model's intentional separation of consecutive messages. Let persona and conversation context govern length, typos and corrections.
- Keep conversation ordering, reply state and typing deadlines authoritative on the server. Persist chat messages before publishing delivery events.
- Handle retries, duplicate submissions, disconnects and restarts without duplicating delivered messages or losing the transcript. Serialize active reply turns for an individual character.
- Supply prompts with the actual localized date and time, bounded recent context, relevant durable memories and the intended relationship context.
- Scope memory to the speaking character, and share character knowledge through explicit configured connections or conversation. Preserve memory provenance and allow corrections.
- Treat memory extraction failure as recoverable independent work. A successful chat must remain successful if a later memory update fails.

## Interface guidance

- Aim for a charming web messenger with the compact, friendly visual vocabulary of the early-2000s internet era.
- Use Blueskies' own branding, visual assets, icons, layouts and details. Use original or appropriately licensed artwork and sounds and include attribution when required.
- Prioritize a functional buddy list, profile details, clear conversation transcript, visible typing state and an accessible message composer.
- Make keyboard navigation, focus, contrast and narrow-screen behavior part of implementation. Restore usable state on refresh or reconnect.

## Engineering practices

- Prefer straightforward, readable, cohesive code. Reuse existing implementations and data contracts when they fit the feature.
- Share types used by both client and server and apply runtime validation to untrusted data crossing boundaries.
- Keep local data migrations explicit and compatible with existing persisted data. For multi-step modifications, use transactions or another clear consistency mechanism.
- Treat model output, imports and user messages as untrusted. Validate file uploads, safely render text and limit server-side requests and filesystem access to the intended operations.
- Apply owner authentication and authorization to all private data and event streams. Use established password and session implementations.
- Keep secrets, passwords, session tokens, private chat logs, uploads, databases and backups out of source control, logs and example fixtures. Use synthetic characters and messages for public examples and tests.
- Keep error messages actionable, particularly for Ollama connection failures, unavailable models, invalid model replies, invalid imports and authentication problems.
- Keep changes focused on the requested work and current milestone. Experimental future systems should follow a demonstrated product need and an updated design decision.

## Testing and completion

- Read package scripts and available CI configuration before choosing verification commands. Once the scaffold exists, run relevant tests, type checks, lint and the production build for affected areas.
- Protect important invariants with appropriate regression coverage, particularly authentication, migrations, import/export, reply ordering, WPM calculations, memory isolation and retries.
- Where behavior depends on a real Ollama model, use a deterministic mock for automated contracts and document any actual model-based qualitative checks separately.
- Verify user-facing flows through their normal entry points. Document limitations or unverified behavior accurately.
- Update the relevant product documentation and roadmap checklist as deliverables are actually completed. Keep installation commands aligned with the code and supported on both deployment paths.
- Prefer focused commits with descriptive messages. Do not commit generated assets, dependency directories or personal application data.
