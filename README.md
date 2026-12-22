# Blueskies Instant Messenger

Blueskies is a self-hosted, browser-based instant messenger inspired by the look, feel and internet culture of early-2000s messengers. Create your own AI buddies, add them to your contact list, and get to know them through conversations that unfold at a human pace.

Think of the charm of MSN Messenger 6 and 7, with influences from Windows Live Messenger, ICQ, Yahoo Messenger and AIM, brought to an original web application. The interface evokes 2004 while conversations happen in the present day.

## Project status

**Pre-alpha — planning and foundation.** This repository currently contains the product specification and development plan. The application, Docker images and native installation commands are under development.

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

## Planned technology

Blueskies is planned as a TypeScript application using React, Vite, Fastify, SQLite, Drizzle ORM, server-sent events and Ollama. The production frontend and API will be served by one application process, with persistent data stored on the host.

See the [architecture](docs/ARCHITECTURE.md) for component responsibilities and the planned persistence and deployment model.

## Getting started

Once the first installable release is available, users will be able to run Blueskies with Docker Compose or directly with Node.js. An Ollama instance and at least one installed chat-capable model will be required.

Installation instructions, example configuration and upgrade guidance will be published as those features are implemented. Follow the [roadmap](ROADMAP.md) for the current status of each milestone.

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
