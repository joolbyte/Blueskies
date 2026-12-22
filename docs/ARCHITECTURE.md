# Architecture

This document covers the implemented foundation and planned v1 features. See [Getting started](../README.md#getting-started) for configuration and commands.

## Technology choices

| Component | Planned technology | Purpose |
| --- | --- | --- |
| Language | TypeScript | Shared types and validation-friendly contracts across the app |
| Browser | React and Vite | Fixed-layout messenger UI and frontend build |
| Backend | Node.js and Fastify | HTTP API, authentication, file handling and conversation orchestration |
| Storage | SQLite and Drizzle ORM | Local relational persistence and versioned migrations |
| Live updates | Server-sent events (SSE) | Delivery, typing, failure and unread events from the server |
| AI | Ollama HTTP API | Character replies and memory extraction |
| Packaging | Docker and Docker Compose | Supported containerized installation, alongside native Node.js |

One Node.js application serves the production frontend, API and event stream. During development Vite can serve the frontend separately using an API proxy. Keeping the production interface and API on the same origin simplifies session handling and installation.

## System overview

```mermaid
flowchart LR
    Browser[Owner's browser]
    Server[Blueskies application]
    DB[(SQLite database)]
    Assets[(Local assets)]
    Ollama[Ollama server]
    Browser -->|HTTP requests| Server
    Server -->|Live events| Browser
    Server --> DB
    Server --> Assets
    Server -->|Model listing and inference| Ollama
```

The browser displays conversation state and sends authenticated requests. The application owns persistence, inference, reply pacing, authentication and recovery. Only the application needs to reach Ollama; the browser communicates with Blueskies.

The server's deployment can use the host's Ollama instance, a separate container or an Ollama server on another reachable machine. The Ollama base URL is an owner-controlled installation setting. A remote instance over Tailscale or the LAN is supported through ordinary network connectivity from the application process.

## Repository structure

A single npm package contains the client, server and shared contracts.

```text
blueskies/
  apps/
    web/              React interface and client API integration
    server/           Fastify application and domain services
  packages/
    shared/           Shared request, response and event contracts
  migrations/         Drizzle SQL migrations and metadata
  docs/               Product and technical documentation
  AGENTS.md
  README.md
  ROADMAP.md
```

Server code should be organized around authentication, profiles, contacts, conversations, memory, Ollama and storage. Keep modules small and colocate their domain logic, tests and data access where practical. Introduce shared code when it is genuinely used across application boundaries.

## Data model

The first migration creates one installation row with a UTC creation time. The server uses better-sqlite3 and Drizzle to apply migrations before listening and closes the connection on shutdown. GET /api/health reads the row each time, returns 503 on database failure and rejects query parameters with 400. Shared Zod schemas validate the health request and responses, including errors shaped as `{ error: { code, message } }`. Fastify logs request IDs, route templates, response status and elapsed time without bodies or query strings.

Migration 0001 adds a singleton owner with a validated JSON profile, a salted scrypt password hash, a credential version and an optional PNG blob. Sharp validates and re-encodes a JPEG or PNG as a 256-pixel square before storage. The host command stores a digest of a single expiring setup or recovery code. Consumption and the account write share a transaction.

Fastify sessions live in the single server process. A fresh signing key on startup ends prior sessions. Each session has an absolute 12-hour deadline and a credential version checked against SQLite. Password changes advance that version. The event stream rechecks authorization before each event and every 15 seconds. Register future private routes inside the protected Fastify scope in apps/server/accounts.ts. Only setup, login, recovery and session discovery have public access there. Mutations require the X-Blueskies header with value 1 and check browser origin and fetch metadata when present. Keep CORS disabled. Credential routes allow eight attempts per minute per IP per route.

Migration 0002 adds UUID-keyed buddies, named contact groups and directed connections between buddies. Each buddy stores validated character JSON, unresolved connection names and an optional normalized PNG. SQLite foreign keys remove links on deletion and clear group membership when a group is removed. The authenticated routes in apps/server/buddies.ts validate presets and decode pictures before writing. A transaction covers group creation, character writes and link updates.

Migration 0003 stores the Ollama origin and model, reply turns and messages. The buddy ID identifies the conversation. Auto-incremented message IDs order the transcript and UTC epoch milliseconds record delivery. Each submission UUID identifies one durable turn. A transaction stores the turn and its owner message. Another transaction stores each assistant message and advances the remaining plan. Only delivered messages appear in HTTP snapshots and SSE delivery events. Reading through a specific message ID leaves later deliveries unread.

One worker per active buddy processes turns in ID order. A failed turn pauses that queue. Restart marks interrupted generation as retryable and resumes persisted typing or pause deadlines. Removing a buddy cancels its worker and cascades through turns and messages. The browser reconciles from GET /api/chats/:id and GET /api/unread on events, reconnect and visibility changes. It polls during stream outages. Snapshots currently include the full transcript.

The Ollama client uses the owner-configured HTTP(S) origin with fixed /api/tags and /api/chat paths and refuses redirects. Listing models times out after eight seconds and generation after three minutes. Responses are capped at 2 MiB. Credentials and URL paths are rejected.

The following records are planned for later milestones.

| Record | Representative fields |
| --- | --- |
| Installation settings | Notification preferences |
| Conversation summary | Character/conversation ID, covered message range, summary text, update time |
| Memory | Character ID, text, kind, source message IDs, importance, timestamps, validity/status |
| Relationship memory | Character ID, relationship context, source references, last update |
| Asset | Local asset ID, media type, storage path and ownership metadata |

Use stable identifiers and explicit relationships. Store timestamps in UTC and display them in the owner's selected timezone. Dates of birth and calendar-only dates retain their local calendar meaning without timezone conversion. Version changes to persisted schemas with migrations, and preserve data across upgrades.

SQLite is the authoritative store for conversation and memory state. Uploaded assets reside in the application data directory and are referenced by database records. Keep generated build output, private configuration, uploads and database files out of version control.

## Conversation orchestration

The server processes a human message as a durable reply turn. Each buddy's active reply turns are serialized to keep generation, context and delivery consistent. Interactions with different buddies remain independent, subject to Ollama resource availability.

1. Authenticate and validate the incoming request. Create the user message with a unique submission identifier and return its durable ID.
2. Obtain the next eligible reply turn and assemble a bounded prompt from the character configuration, its relationship and memories, the relevant owner profile fields, current localized date/time and chat history.
3. Resolve the character's selected model, falling back to the configured default, and ask Ollama for an ordered sequence of natural chat responses.
4. Validate the model output. Prefer a structured response containing individual message texts. An otherwise usable plain-text response can become one message when parsing fails. If output is unusable, expose a recoverable error.
5. Persist the generated reply plan. For each pending message, calculate its typing duration, emit the typing event and wait until its delivery time.
6. Save the delivered message with its assigned conversation sequence, publish the delivery event, and continue the same turn if additional messages remain.
7. Finalize the turn. Milestone 5 extracts memory after delivery. A memory extraction failure leaves the successful conversation and memory cursor intact and can be retried on a later turn.

The conceptual event stream includes `turn.started`, `typing.started`, `typing.stopped`, `message.delivered` and `turn.failed`. Event payloads should include the conversation and relevant turn/message identifiers. The HTTP API remains the authoritative source for reconstructing state on initial load and reconnection. The browser never delivers pending messages on its own local timers.

### Ordering, retries and interruptions

Messages from both parties are ordered by durable conversation sequence. Submissions from a retry or multiple browser tabs use idempotency identifiers to avoid creating duplicate messages. Persist a message before broadcasting its event. A lost event or duplicate event is reconciled using message IDs and a server snapshot or messages-since cursor.

If the owner sends another message during an active reply turn, store it immediately and associate it with the next eligible turn. Its context must account for previously delivered messages. A single buddy should not have competing generation tasks whose outputs race each other into the conversation.

If a generation or delivery fails, preserve successfully persisted messages, end any stale typing state and surface a recoverable status. A retry operates on the responsible reply turn and its undelivered work; it should never repeat messages already delivered. Where a restart interrupts an active turn, recover necessary state from storage and either resume the pending reply or expose an explicit retry. No independent character scheduling or background conversations are needed.

An already requested reply may finish when the owner closes a tab. Its origin remains the user's message; there are no automatically initiated conversations or requirements to simulate a character's activity while the owner is absent.

## Memory subsystem

Memory is per character and built on persistent conversation history. Use the same inference backend for extracting structured facts and summaries, with a versioned output format, validation and an explicit context budget. Store source references so memory has provenance and can be corrected. Keep retrieval simple and local initially, with text matching, recency and importance.

The character_memory table stores one JSON state per buddy, including an extraction cursor and revision. The memory_episode table holds chronological turn summaries. Both tables cascade when the buddy is deleted. Validated extraction and episode insertion commit together. Owner edits use revision checks so an in-flight extraction cannot overwrite them.

The [character and memory specification](CHARACTERS_AND_MEMORY.md) defines the behavior and quality criteria in more detail. Embedding stores or separate model services can be considered when experience with real conversations reveals a concrete need.

## Owner access and data ownership

The installation has one owner. First-run setup must be deliberately authorized by the host owner, for example through a generated bootstrap secret or local setup command, and permanently disabled once an account exists.

Use an established password hashing implementation with a modern algorithm and per-password salts. Server-controlled sessions are revocable and expire; browser cookies used for sessions are `HttpOnly`, use an appropriate `SameSite` policy, and use `Secure` for HTTPS deployments. Require session authorization for conversations, profiles, settings, private assets, exports and the event stream. Protect state-changing browser requests against cross-site requests, rate-limit login attempts and provide a host-side recovery path.

The Ollama address is a private owner setting. API requests originate from the server and target the configured Ollama instance; model-generated content cannot issue arbitrary server requests or perform privileged operations. Treat model output, character imports, messages and metadata as untrusted input. Validate data at boundaries, safely render plain message text, and constrain uploaded files to the application's managed storage directory.

Deployment guidance will cover local access and authenticated HTTPS behind a reverse proxy or private network. A private network connection to Ollama remains distinct from application account authentication.

## Configuration and installation

The production configuration should have simple defaults and a small explicit surface for the application listen address, port, data directory and deployment-specific session and proxy settings. The owner configures Ollama connectivity and model selection in Blueskies itself. Configuration names and defaults will be defined alongside their implementations.

Docker Compose will bundle Blueskies with a persistent application data volume, allowing owners to connect to their existing Ollama server. A native installation will run the same server and frontend build using Node.js. Optional examples for running Ollama alongside Blueskies can be added when the corresponding topology has been verified.

Backups include the database and local assets as a consistent snapshot. SQLite may have active journal/WAL files; the supported backup procedure must account for the live database or stop the service for a consistent copy. Restore documentation must cover the application data directory and compatible schema versions. Normal upgrades run migrations with documented backup steps and retain user data.

## Verification priorities

- Unit-level checks for typing duration, conversation context assembly, model output validation, memory retrieval and versioned exports.
- Integration checks for authenticated APIs, migrations, ordered message delivery, retry idempotency and recovery after restart.
- End-to-end coverage of first-run setup, buddy creation, model selection, the full typing-to-message flow and memory continuity.
- Deployment checks for both Docker and native installation, including data persistence, backups and restores.
- Manual qualitative conversations using different Ollama models and personality briefs to evaluate realism. Record which model and configuration were used when reporting an issue.
