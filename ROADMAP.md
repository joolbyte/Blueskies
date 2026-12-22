# Blueskies roadmap

The first installable release should deliver a complete, believable one-to-one instant messaging experience. Milestones describe deliverables and completion criteria rather than calendar deadlines. They are listed in dependency order; individual tasks may overlap when their prerequisites are ready.

**Current stage:** Milestone 5 is implemented and verified with deterministic inference tests and an initial live model fidelity evaluation. Milestone 6 is next.

## Milestone 0 — Project foundation

Establish a shared definition of the application and the technical direction before implementation.

- [x] Establish the public GitHub repository and `main` branch.
- [x] Document the product requirements, architecture and character behavior.
- [x] Establish the initial open-source license and contributor guidance.
- [x] Document repository-wide coding agent instructions.

Completion criteria: the repository is publicly accessible, the documentation is committed to `main`, and contributors can identify what belongs in v1.

## Milestone 1 — Application and persistence foundation

Create a working application skeleton that runs locally and has the foundations for future features.

- [x] Scaffold the TypeScript, React/Vite and Fastify application.
- [x] Serve the production frontend from the backend and configure the development workflow.
- [x] Establish shared API contracts and runtime input validation.
- [x] Introduce SQLite, Drizzle ORM, migrations and the persistent data directory.
- [x] Establish structured logs, health checks and readable error responses.
- [x] Add formatting, linting, TypeScript checking, automated tests and CI for the actual application commands.
- [x] Define configuration for the listen address, port and data directory.

Completion criteria: a fresh checkout can install dependencies, run migrations, start the application and build it for production using documented commands. The health endpoint and database survive a restart, and CI verifies the build.

## Milestone 2 — Authentication, onboarding and user profile

Make the installation private to its owner while presenting the experience of a genuine instant messenger account.

- [x] Build first-run single-account setup using an owner-controlled bootstrap mechanism.
- [x] Implement password hashing, login, logout, authenticated sessions and access control.
- [x] Provide password change and a documented host-side recovery method.
- [x] Create an editable profile including display name, avatar, personal message, online status, birthday, biography and optional details.
- [x] Implement local avatar storage, controlled upload validation and authenticated access to private assets.
- [x] Add user timezone settings, defaulting to the browser's local timezone during setup.
- [x] Protect mutation endpoints and the event stream consistently with the session model.

Completion criteria: the owner can initialize an empty installation, sign in after restarting it, edit their profile, and sign out. Unauthenticated clients cannot access chats, profiles, uploads or settings, and the initial setup cannot create a second account.

## Milestone 3 — Buddies and character editor

Allow owners to create, organize and personalize their own AI contacts.

- [x] Create contact and character persistence with stable identifiers.
- [x] Build the buddy list, contact profile card and new/edit character screens.
- [x] Support name, age or birthday, avatar, pronouns, interests, biography, personal message and presence/status.
- [x] Add structured personality and communication traits, a free-form character brief and a configurable typing speed in WPM.
- [x] Support initial relationship context and optional links to other characters the buddy knows.
- [x] Provide contact groups and basic organization, including renaming and moving buddies.
- [x] Implement character preset import/export with a versioned format and clear validation failures.
- [x] Define the owner-controlled deletion flow and its effect on conversations, memory and assets.

Completion criteria: the owner can create, customize and organize several distinct buddies. Their profiles and settings persist across restarts. An exported preset can be imported into a fresh installation with its character configuration and avatar intact.

## Milestone 4 — Ollama and live conversations

Deliver the first end-to-end direct conversation with realistic pacing.

- [x] Implement the server-side Ollama client with a configurable base URL, connection check and installed model listing.
- [x] Provide a default model setting and per-character model selection.
- [x] Build one-to-one conversations, chronological message history, a composer and unread state.
- [x] Assemble prompts from character configuration, time, the user profile, recent conversation and initial relationship context.
- [x] Obtain and validate a response containing one or more message texts, with a safe fallback for usable plain text from less capable models.
- [x] Persist outgoing messages before starting generation and handle duplicate submissions safely.
- [x] Implement server-owned typing duration from the generated message length and the configured WPM.
- [x] Deliver individual message bubbles and typing updates through server-sent events, with pauses between consecutive messages.
- [x] Handle generation failures, unavailable models, disconnects, interrupted replies and explicit retries.
- [x] Recover authoritative conversation state when the browser refreshes or reconnects.
- [x] Verify that conversation content and timestamps remain consistent across page reloads and multiple open tabs.

Completion criteria: the owner can send a message and receive one or more correctly ordered replies from the selected Ollama model. Slow and fast typing settings produce predictably different typing durations. A local or remote Ollama failure is recoverable without duplicate outgoing messages or fabricated character replies.

## Milestone 5 — Persistent memory and character fidelity

Give characters continuity throughout long-running conversations while keeping the memory system understandable and maintainable.

- [x] Add bounded recent history and a rolling chronological summary of older conversation.
- [x] Represent important durable facts, preferences, shared events and inside jokes as stored memories with provenance.
- [x] Store a per-character account of the relationship and its meaningful changes.
- [x] Extract memory updates from completed conversation turns using Ollama and validate them before persistence.
- [x] Implement context retrieval using relevance, recency, importance and the current conversation, with a deterministic fallback for simpler models.
- [x] Include known contacts only where their relationship to the speaking character has been explicitly established.
- [x] Handle corrections, outdated memories, duplicates and owner-controlled removal.
- [x] Prevent context from growing without bounds and keep raw conversation history available for review.
- [x] Evaluate diverse writing styles, appropriate short and multi-message responses, conversational continuity and awareness of the real local time and date.

Completion criteria: after an installation restart and a long conversation that exceeds the recent-message window, a buddy can recall meaningful earlier information when relevant. Separate buddies retain independent memories, and a memory extraction failure never removes the user's conversation history.

## Milestone 6 — Interface and instant messenger culture

Make the usable chat application recognizably Blueskies, with a consistent visual and interaction language inspired by early-2000s IM clients.

- [ ] Establish an original palette, typography, icon family, wordmark and component styles.
- [ ] Polish profile headers, buddy list sections, status indicators, chat tabs/panels, message transcript and composer.
- [ ] Add profile picture and status displays, classic-style timestamps, text emoticons and a characterful empty state.
- [ ] Design distinct loading, typing, connection error and unavailable-model states.
- [ ] Add configurable incoming-message sounds and unread indications using original or appropriately licensed assets.
- [ ] Verify keyboard navigation, focus states, text readability, contrast and reduced-motion preferences.
- [ ] Support a narrow browser viewport without requiring floating desktop windows.
- [ ] Evaluate whether optional nostalgic features such as nudges, custom conversation backgrounds and richer emoticon selection fit the v1 schedule.

Completion criteria: the entire core workflow shares a coherent visual identity and feels like a web messenger from the early-2000s internet era. Essential tasks remain usable on both desktop and narrow screens. Original or appropriately licensed assets are included with required attribution.

## Milestone 7 — Self-hosting and release readiness

Package the complete application into a supported, approachable self-hosted release.

- [ ] Provide a production Dockerfile and Docker Compose configuration with a persistent data volume.
- [ ] Document native installation, build, startup, configuration, shutdown and upgrade steps.
- [ ] Document connection options for an existing Ollama instance on the host, LAN or a private network such as Tailscale.
- [ ] Validate that the application works with its Docker and native deployment arrangements.
- [ ] Provide complete backup and restore instructions for database, uploaded assets, conversations and memory.
- [ ] Implement or document portable character backups including owner-selected conversation and memory data.
- [ ] Verify upgrades preserve accounts, profiles, messages, character settings and memory.
- [ ] Complete end-to-end acceptance tests for onboarding, buddies, chats, memories, exports, reconnects and restarts.
- [ ] Document supported environments, limitations, troubleshooting and the authenticated deployment model.
- [ ] Tag the first v1 release and publish release notes and installable artifacts.

Completion criteria: an owner can follow the published instructions to install Blueskies both with and without Docker, connect an Ollama model, create an account and character, converse with that character, restart or upgrade the instance and retain their data.

## Beyond v1

These ideas can be evaluated after the core experience is stable. They carry no release promise.

- Autonomous conversation initiation, system-controlled availability, schedules and simulated daily life.
- Group conversations and richer character-to-character relationships.
- External AI provider integrations with API keys.
- Multiple human accounts with separately owned data.
- More nostalgic interaction features, themes, emoticons and sounds.
- More sophisticated retrieval or optional embeddings if actual conversation evaluation shows a need.

New work should address an existing shortcoming or a clearly defined feature. Expansion of scope requires updating the product specification and roadmap.
