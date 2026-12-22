# Contributing to Blueskies

Blueskies is an open-source project dedicated to the feel of classic instant messaging and the depth of believable AI character conversations. Contributions to the application, documentation, accessibility, deployment, original visual assets and character behavior are welcome.

## Project stage

Read the [product specification](docs/PRODUCT.md), [architecture](docs/ARCHITECTURE.md) and [roadmap](ROADMAP.md), which define the intended first release. Follow the [native setup](README.md#getting-started) with Node.js 24.

Milestones and roadmap checkboxes distinguish available functionality from proposed features.

## Getting involved

1. Look through the roadmap and existing GitHub issues for work that is already planned.
2. For bugs, describe the expected and actual behavior, reproduction steps and relevant environment details. For character-behavior problems, include the selected model and a synthetic or anonymized conversation example when useful.
3. Discuss large features or architecture changes before investing significant effort, especially when they introduce character autonomy, multiple accounts or new inference backends.
4. Fork the repository, make a focused branch and open a pull request describing the user-facing changes and verification performed.

## Development principles

- Prioritize the quality of direct chat, memory and typing behavior.
- Follow the existing architecture and conventions. Use readable TypeScript, explicit boundaries and clear API validation.
- Preserve existing user data and verify compatibility with database migrations and versioned character files.
- Keep Docker and native installation paths supported.
- Avoid introducing services or complexity that the v1 feature set does not require.
- Use original or appropriately licensed visual assets. Include asset attribution and license information where required.
- Treat accessibility, readable feedback and keyboard interaction as part of the application experience.

See [AGENTS.md](AGENTS.md) for repository-wide implementation invariants and verification guidance, which also apply to human contributors.

## Testing

Use `npm run format` to format source and `npm run check` to run the checks used by CI. Run `npm test` for the server tests alone. After editing `apps/server/schema.ts`, run `npm run db:generate`, review the SQL and commit the migration with its metadata. Test both fresh and existing databases. Leave applied migrations unchanged. Test any changed workflow through its normal entry point and report the commands performed in the pull request. Pure logic and request/response contracts should be testable without a running large language model. Conversation realism benefits from manual checks using actual Ollama models and several contrasting personalities.

Use fictional test profiles and conversation fixtures. Public issues, screenshots, attachments and logs should omit passwords, session tokens, private server addresses and personal chat data.

### Milestone 4 verification

The server tests use a deterministic local Ollama stand-in for queued multi-message replies, timing, interrupted generation, retry, unread messages and restart recovery. For a live check, use a temporary data directory, select an installed model, open the same buddy in two tabs and compare the transcript and timestamps after reloading. A local Chrome check with `gemma3:4b` and a fictional drummer produced a short in-character answer in both tabs. A separate browser check with scripted replies verified recovery after disconnecting during typing and clearing unread counts after returning to the conversation.

### Milestone 5 verification

The deterministic server integration test checks memory extraction, source IDs, isolation, owner corrections and removal, a failed extraction, and recall after a restart and beyond the recent window. Run the same synthetic scenario on a local Ollama model with contrasting character styles to assess qualitative fidelity. Record the model and configuration. A synthetic live check using gemma3:4b recalled jasmine tea after restarting the database and adding 17 intervening turns. A casual lowercase buddy and a formal buddy produced short, distinct replies. The model correctly identified Tuesday for the Europe/Oslo date, but supplied an inaccurate clock time. The prompt now explicitly identifies the actual 24-hour local time; exact natural-language time reporting remains model-dependent.

## License

Contributions to Blueskies are made under the repository's [MIT License](LICENSE), unless a clearly identified third-party component is distributed under its own compatible license.
