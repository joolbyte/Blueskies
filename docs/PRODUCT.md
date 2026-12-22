# Product specification

## Vision

Blueskies Instant Messenger is a self-hosted web application inspired by the interfaces, behaviors and culture of the major instant messengers of the early 2000s. MSN Messenger versions 6 and 7 provide the primary design reference, with additional inspiration from Windows Live Messenger, ICQ, Yahoo Messenger and AIM.

Blueskies is its own original web messenger. Its atmosphere belongs to the early-2000s web, and its users and conversations exist in the present day. There is one real human user per installation. Every buddy is a locally served AI character, created by the owner and powered by Ollama.

The goal is the pleasure of getting to know individual, believable characters through the familiar experience of logging into a messenger, choosing a buddy and chatting.

## Experience goals

- Fast access to a familiar buddy list, contacts, profiles and conversations.
- A distinct writing style and personality for every character, expressed consistently across conversations.
- Believable short exchanges, occasional consecutive messages, corrections and pauses that vary with the character.
- Typing speed derived from the character's configured WPM and the actual generated words.
- Long-term continuity through a persistent memory of meaningful past conversations and changing relationships.
- Minimal setup burden for a self-hosted application. Owners supply their own local Ollama models and manage their own data.

## Core v1 requirements

### Account and profile

An installation has one authenticated human account. First-run setup creates the owner account. The account has a login identity, password and persistent profile. Logging out and returning to the instance resembles signing into an IM account.

The profile supports a display name, picture, personal message, online status, birthday, biography and optional personal details. The owner can update these fields. Relevant profile information can be supplied to characters as conversational context.

Milestone 2 uses the username as the initial display name and suggests the browser time zone. The owner can add pronouns and location, select a presence, and upload or remove a JPEG or PNG picture up to 2 MiB and 16 megapixels. Host-issued codes authorize setup and recovery. See [Getting started](../README.md#getting-started).

The interface and character context use the actual current date, time and user timezone. Birthdays are stored as calendar dates, with year or age supplied when applicable. Personal profile elements are optional except for the fields required for account setup.

### Buddies and characters

The owner can create, edit, organize, import, export and delete their AI contacts. Each contact has a stable identity, a customizable display profile, a personality brief, structured traits and its own WPM setting. The application supports different Ollama models for different characters, with an installation-wide default as a convenience.

Characters appear in the buddy list with their configured profile and presence information. The character's relationship with the user develops through conversation. When configured, a character may know factual profile information or a relationship description about other buddies.

The buddy list is the signed-in home screen. It groups contacts by name of group and sorts buddies by display name. Each profile card opens the editor, preset export and a separate deletion confirmation. Removing a group moves its members to Ungrouped. Deleting a buddy removes its profile, picture and incoming and outgoing links. Other profiles and exported files remain. Deletion also permanently removes that buddy's transcript and pending replies. Deletion also removes stored memories and summaries.

See [Characters and memory](CHARACTERS_AND_MEMORY.md) for the detailed character and conversation requirements.

### Direct conversations

Selecting a buddy opens a one-to-one conversation. The owner can view existing messages, enter a new message, send it and receive individual character messages in order.

Character responses vary according to the persona and current conversational context. A character can reply in one message or several consecutive messages and can follow up without waiting for the owner to write again, as part of the response to the latest user interaction.

Once generated, each outgoing character message has a real typing interval derived from its content and the configured WPM. The UI indicates when the buddy is typing. Individual messages are delivered when their typing intervals expire.

The owner can see unread messages and reopen past conversations. Message history is persisted on the server. The application handles temporarily unavailable Ollama servers, invalid model responses and interrupted browser connections with understandable feedback and recoverable states.

In Milestone 4, selecting a buddy opens the conversation. Each tab remembers its open buddy across refresh. The transcript shows timestamps in the chosen time zone. Viewing a conversation in a visible tab clears unread messages through the last received message across the account. A failed turn blocks subsequent replies for that buddy until the owner retries it.

### Character memory

Memory is a core feature of the experience. Characters can remember facts the user has shared, memorable conversations, important events, recurring interests and the development of their relationship over time. Conversation history and memory remain available after a restart. The system prioritizes significant memories and supports corrections. The conversation header opens the memory panel, where the owner can review, correct or remove remembered details and edit relationship context or clear the summary.

Different characters maintain their own relationship and memories with the owner. Shared character knowledge is intentional and limited to established connections. An owner can export and back up character data, including their private history and memories when selected.

### Ollama

Ollama is the supported inference backend for v1. The owner configures the Ollama server address, checks connectivity, sees installed models and chooses models through the interface. The application should accommodate any installed model that can produce usable conversational text and surface failures when a model cannot fulfill a request.

An Ollama server may run on the same machine as Blueskies or on another machine reachable from the Blueskies backend, such as through a LAN or Tailscale connection. Ollama-specific networking and resource requirements depend on the host configuration. Simple model selection is the primary owner-facing control.

### Portability and self-hosting

Blueskies ships as an open-source project with Docker and native installation paths. Data lives on the host and survives application updates and container replacement. Owners have documented backup and restore procedures covering the database and local assets. Character configuration can be shared through versioned import/export formats.

## Interface direction

The application uses a fixed, browser-native layout. Reference material comes primarily from MSN Messenger 6 and 7, including their compact buddy lists, display names, personal messages, avatars, presence colors, toolbars and informal conversation transcripts.

Blueskies develops its own distinctive presentation through original branding, assets, layout and details. Early-2000s web qualities such as compact controls, subtle gradients, beveled frames, friendly illustrations, playful icons and interface sounds are useful design vocabulary. Present-day accessibility and browser usability remain important.

The main screens are:

| Screen | Main actions and content |
| --- | --- |
| Welcome / sign-in | Owner setup or login |
| Messenger | User profile header, buddy list, contact groups, presence, unread indicators and navigation |
| Conversation | Buddy details, message history, typing feedback, timestamps, composer and emoticons |
| Buddy profile / editor | Identity, personality, profile, WPM, model and import/export |
| Owner profile | Account information and editable messenger profile |
| Settings | Ollama connection, default model, time zone, notification preferences and data management |

Classic elements such as nudges and richer emoticon packs can be added based on their value and implementation cost. The native desktop metaphor of draggable windows is outside the planned layout.

## Example user journey

1. Install and start Blueskies, using Docker or the native instructions.
2. Create the owner account and configure the Ollama connection.
3. Choose a default model and personalize the owner profile.
4. Create a buddy named Maya, set her age, interests, personality brief, messaging style and typing speed.
5. Find Maya in the buddy list and send a message.
6. Watch Maya's typing indicator, receive her messages one at a time and respond naturally.
7. Return another day to continue the conversation. Maya can recall relevant prior experiences and react to the current date and time.
8. Export a character preset to share, or back up the character's private history and memory for restoration.

## Explicitly deferred scope

V1 centers on direct chats triggered by the owner. Spontaneous initiation, independently simulated schedules, sleeping habits, life events, character-controlled online status changes and an autonomous social world are deferred. A buddy may still comment on the real time of day in a reply, according to their personality.

Group chats, multi-human accounts, external AI APIs, and advanced inference parameter controls are also deferred. There is no requirement for independent character activity while the browser is closed. See [the roadmap](../ROADMAP.md) for future candidates and milestone definitions.
