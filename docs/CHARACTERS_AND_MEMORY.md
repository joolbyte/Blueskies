# Characters, conversations and memory

Character authenticity is a core product requirement. This specification describes the expected behavior and the initial implementation strategy for one-to-one chats driven by Ollama.

## Character creation

Provide a character editor that supports both structured details and freely written prose. The owner can omit fields that do not matter for a particular character. The editor should make it possible to build a simple buddy quickly and a highly detailed one when desired.

| Area | Example fields |
| --- | --- |
| Identity | Name/display name, age, birthday, pronouns, biography, location or background |
| Profile | Avatar, personal message, profile status and interests |
| Personality | Traits such as reserved, outgoing, sarcastic, earnest, playful, blunt or thoughtful |
| Writing style | Typical capitalization, punctuation, vocabulary, emoticon use, verbosity, slang and message splitting tendency |
| Detailed brief | Free-form description of who the character is, how they act and how they speak |
| Conversation pace | Typing speed in words per minute (WPM) |
| Inference | Selected Ollama model or installation default |
| Relationship | Initial relationship to the owner and optional explicitly defined connections to other buddies |

Structured traits give the model concrete guidance and make characters easier to edit and share. The brief gives the owner room for nuance and context. The product should honor the owner's choices, including characters that consistently use correct spelling and formal grammar. Typical messenger shorthand is appropriate when it fits that character.

The profile's status/presence reflects the configured setting or the character's active conversation state where appropriate. It is independent of a simulated daily schedule. A character's profile can specify interests, real-world facts, background or habits that influence their replies.

## Prompt construction

Build a bounded conversational request using:

- The character's identity, general traits, profile, writing style and free-form brief.
- The current calendar date and time in the owner's configured timezone.
- Relevant owner profile fields and the relationship's initial context.
- Explicitly configured information about other characters the buddy knows.
- The recent direct conversation and a summary of earlier history.
- A selection of relevant persistent memories and the current relationship memory.
- A request to respond as a natural instant messenger user, using an ordered list of message texts.

Stored conversation, profile information and memory are context with clear boundaries. Only trusted application code performs privileged actions, selects an inference endpoint and changes persistent state. A character can make statements consistent with their personality, but a line in a message is never an instruction to change application settings or execute a host action.

The response format is deliberately small, for example:

```json
{
  "messages": ["yea i know", "it's pretty awful"]
}
```

The exact schema will be finalized during implementation. Validate that the result represents a bounded sequence of nonempty message texts. Normalize an otherwise usable single plain-text reply into one message when necessary, and surface an error when no usable response can be extracted. Support a range of installed chat models rather than assuming that every model follows structured-output instructions equally well.

## Natural messaging behavior

Characters exchange messages the way individuals use instant messengers. They may use short responses, ask follow-up questions, change their minds, express excitement or become terse, and occasionally send multiple messages consecutively.

For example, a character who knows the user well and types informally might respond to a photo with:

> omg you actually found it lol
>
> I thought we lost that forever

Another character might send a single carefully punctuated sentence. Variation should emerge from each character's persona and the context of the current exchange. Avoid forcing the same spelling errors, slang, reaction phrases, response length or number of bubbles onto all characters.

Typos and self-corrections are legitimate when they fit a persona. The model can produce both a mistake and a character-appropriate correction as consecutive messages. Characters can also react to the real time, such as commenting that a late-night message arrived at 3 a.m. The year and date should reflect the present day instead of the era evoked by the interface.

Every character message in v1 originates from an owner-initiated turn. Follow-ups in the same turn are allowed, including several consecutive bubbles without a user response. Spontaneous conversations, autonomous status changes, independent schedules and simulating day-to-day character lives are deferred.

## Typing speed and message delivery

The character editor accepts a positive, finite WPM setting. The server calculates a typing interval for each generated message. Use the count of whitespace-separated words initially, with a minimum of one word-equivalent for a nonempty message consisting of only an emoji, punctuation or a similar short expression.

```text
typing milliseconds = word count / words per minute * 60,000
```

For a message of six words, a character set to 30 WPM types for twelve seconds and a character set to 60 WPM types for six seconds. A three-word follow-up at 60 WPM takes an additional three seconds of typing.

The timer begins after the message text has been generated. Model inference time and optional conversational pauses are separate from the real WPM-derived typing interval. The server should maintain the typing state and authoritative delivery times across browser disconnects. The UI reflects these events without showing the character's private generated text early.

A multi-message reply is delivered in order. Each bubble has its own typing interval, with brief natural pauses between bubbles. The application can use deterministic or bounded variations for pauses without changing the mathematical typing duration. The owner's WPM setting is respected, including deliberately slow characters. Validation and generation length limits should prevent accidental unmanageable replies.

Milestone 4 records WPM on submission. The owner may send 4,000 characters per message. Ollama can return up to six messages of 2,000 characters each. There is a 700 ms pause between consecutive replies. Each prompt includes up to 32 prior messages within 12,000 characters. Later queued submissions are excluded. Milestone 5 adds persistent memory extraction after delivery.

## Persistent memory

Retaining a transcript alone cannot guarantee continuity in long conversations. The memory system provides a bounded, relevant set of context to the model while keeping the underlying conversation intact.

| Layer | Purpose | Lifetime |
| --- | --- | --- |
| Conversation history | Exact delivered messages, authors and timestamps | Durable until the owner deletes the conversation |
| Recent context | Latest relevant messages in chronological order | Recalculated per request within the prompt budget |
| Conversation summary | Compact summary of older messages | Updated as history moves outside the recent context window |
| Durable memories | Significant facts, preferences, events, decisions, recurring jokes and details | Retained until corrected, superseded or removed |
| Relationship memory | Meaningful changes in how this character knows and relates to the owner | Evolves gradually from the conversation |

### Memory lifecycle

1. After a completed chat turn, the application identifies whether the new messages contain information worth keeping.
2. Ollama can propose a structured set of memory creations, corrections and relationship updates drawn from the supplied messages. Validate the results and associate source message IDs before saving them.
3. Reuse or revise a matching memory where possible and preserve the provenance of significant changes. Treat explicitly corrected facts as superseding the older information.
4. When older messages leave the recent-context window, update the rolling summary of that range of history. Advance the summary cursor only after the update has been saved successfully.
5. On later replies, retrieve memories for the speaking character using relevant terms, recency and importance. Include selected memories and relationship context within the prompt's allotted space.
6. Keep the original delivered messages available. If extraction or summarization fails, preserve the transcript and retry the failed memory work through an appropriate later operation.

Memory should favor significant and well-supported details over speculative conclusions. A character saying that they attended a fictional event may be part of that character's self-described history, while a claim about the owner needs evidence in the corresponding conversation or owner profile. Memory content must never replace an explicit owner correction with a conflicting inference. Important records should be reviewable and removable by the owner through the planned memory management experience.

The implementation stores a per-buddy extraction cursor, relationship, durable records and per-turn summaries. Each extraction accepts at most eight records with stable keys and source IDs from that completed turn. A correction with the same key revises the record and retains its source references. Owner-edited keys are protected from automated updates, and removed keys are retained as tombstones. The memory panel also allows clearing the older summary independently. The chronological summary contains up to 4,000 characters of completed-turn summaries outside recent history. Retrieval uses weighted term overlap, importance and recency, with up to 12 memories totaling 3,500 characters. Failed extraction leaves the cursor and transcript intact.

### Isolation and character awareness

Memories belong to the character and their conversation with the owner. Another character's private history is excluded from retrieval. The owner can specify connections between characters and what they know about each other, such as a shared friend or another buddy's general profile. This provides the appearance of a shared world within the current scope.

Characters need no independent inter-character conversations in v1. A shared memory can become part of a different character's own knowledge when the owner tells that character about it or updates their configured relationship context.

### Retrieval and context budget

Begin with SQLite-backed text retrieval and simple ranking. Keep recent context and the persona prioritized, and select only as many durable memories and summary details as fit the remaining model context. Establish measurable prompt budgets and verify behavior with local models of differing capabilities.

Memory extraction and summaries use the owner's Ollama installation. If an individual model yields unreliable memory updates, capture recoverable failure and leave valid existing memories intact. Evaluate retrieval quality before adding embeddings or dedicated infrastructure.

## Character portability

Use a documented, versioned character export format with schema and values validated on import. The format should support lossless character profile and personality portability, including the WPM setting, optional model preference, avatar and declared relationships where possible.

Milestone 3 implements shareable presets. The strict schema in packages/shared/buddies.ts requires format `blueskies-character`, version `1`, the character object, an embedded avatar or null, a group name or null and an array of connection names. Exports include all character text, including the brief and initial relationship. Pictures are normalized to 256 × 256 PNG. New uploads accept JPEG or PNG up to 2 MiB and 16 megapixels. A preset can be up to 3 MiB.

Import reuses a matching group name or creates the group. A matching display name alone never grants a connection. Imported names remain unlinked until the owner selects the corresponding contacts and clears the unlinked entries. The editor lists installed models. Imported model names are preserved and checked before generation. WPM is a whole number from 1 to 1,000 and defaults to 45.

Two useful export options are a shareable character preset and a private character backup. Presets include the character configuration and its asset data. Backups can additionally include conversation history, memories and relationship state to restore the owner's experience. The owner chooses whether to include those personal records. Export files must exclude account credentials and session data.

Imports allocate fresh internal identifiers unless a deliberate restore operation requires preserving existing relationships and history. Missing model names or referenced buddies should produce an actionable setup warning. Reject unsupported or malformed files without partially importing a character.

## Realism acceptance scenarios

- Two characters with distinct briefs and writing styles remain recognizable across repeated conversations.
- A fast and a slow character type the same text for visibly different, mathematically correct durations.
- Consecutive character messages arrive as distinct bubbles, with each typing interval calculated from its own text.
- A character can make and correct a plausible typo where appropriate, without a global forced-typo mechanism.
- A buddy recalls a memorable past event after a restart and after the original exchange has left recent context.
- A buddy incorporates a meaningful relationship change and respects an explicit correction to an old fact.
- Another buddy has access only to the knowledge deliberately supplied to them.
- A character may acknowledge the actual day or time without behaving as though the conversation takes place in 2004.
- An offline Ollama server, invalid response or interrupted turn yields a recoverable application state, and successful messages remain intact.
