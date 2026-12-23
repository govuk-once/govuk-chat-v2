# Design

> ⚠️ **This is AI generated.** It needs work on it for human consumption.

## Scope

The API is named the Agentic Chat API, to tell it apart from the Chat API it
would replace and from any API that follows it. Every path is under
`/agentic-chat`, so a new API can sit beside it under a prefix of its own.
Changes within this API are new versions of it, not new APIs.

A client calls the API on behalf of its end users. Through it, a client can:

- create a conversation for an end user, and show it
- add the end user's message to a conversation, and receive the assistant
  message as a stream of events
- list a conversation's messages, a page at a time, starting with the latest
- give feedback on an assistant message

It doesn't yet cover:

- messages the assistant sends unprompted, which would need a stream that stays
  open for a whole session, so likely a new API
- interrupts, where the agent pauses for the end user to answer before it
  carries on
- what the agent is doing while it works, such as which tools it's using
- shared state between the client and agent, which AG-UI has
- resuming a stream after a lost connection

## Principles

- **Inspired by AG-UI, not built on it.** It keeps AG-UI's idea of streaming a
  reply as events that start, change and end. But AG-UI is close to how an
  agent works inside, it's stateless while GOV.UK Chat keeps state, and it
  would be hard to version, so this API doesn't use it.
- **Domain specific.** The API is for GOV.UK Chat, so it models its domain
  directly: conversations, user and assistant messages, and the kinds of
  component GOV.UK Chat shows, such as a guardrail being triggered, rather than
  a general framework for any agent.
- **Focused on the UI, not the data.** A message holds what's needed to show
  it, as blocks in the order they're shown, not a log of everything the agent
  did. Component blocks are named for the component a client should render,
  not the data behind them. Messages aren't meant to rebuild the agent's
  memory.
- **A small, stable core.** The shape of the API should stay the same between
  versions, with most change in the kinds of block and input. The server
  creates every id.

## Versioning

The API is versioned by integer, such as `1`. A client requests the version it
was built for in the path, after `/agentic-chat`, as in
`/agentic-chat/v1/conversations`. Every request names its version, and each
version has its own OpenAPI document. The version is only ever in paths, never
in the data.

Client apps won't update quickly, and end users won't be forced to, so several
versions will be in use at once. We aim to support two or three at a time. How
long a version is supported after a newer one is released isn't decided yet.

Each version has a status, which says what clients can expect of it. A draft
is still being designed, and isn't deployed, so its spec can be worked on and
merged before clients can use it. An experimental version may change in
breaking ways while it settles. Once a version is stable, we keep to the rules
below. A deprecated version still works until it's retired, when it's removed.

Once a version is stable, a breaking change needs a new version. Following
[GitHub's API versioning](https://docs.github.com/en/rest/about-the-rest-api/api-versions),
these are breaking:

- removing an endpoint
- removing or renaming a parameter or field
- adding a required parameter or field to a request, or making an optional one
  required
- changing the type of a parameter or field
- removing an enum value
- adding a validation rule to an existing parameter or field
- changing authentication or authorisation requirements

These are additive, so they're made in every supported version without a new
one:

- adding an endpoint
- adding an optional parameter, header or request field
- adding a response field or header

New kinds of component block, block and stream event are additive to the API,
but a client can only handle the ones it knows, so they come in a new version.
The exception is a kind that only comes in response to an optional request
field, as only a client that knows the kind would send that field. The agent
knows the client's version, and only makes the kinds of component block that
version has. A client reading a conversation written for a newer version, such
as an end user with the app on two devices, gets a fallback block in place of
any it doesn't have, or nothing for one without `fallbackContent`, as it has
nothing relevant to show.

A new version inherits everything from the one before, and overrides what
changes, rather than every part opting in to each version.

## Client expectations

A client is expected to:

- request the version it was built for, and send `end-user-id`, on every
  request
- create a conversation before adding messages to it, and take every id from
  the server
- follow the URLs the API gives, such as `messagesUrl`, `feedbackUrl` and a
  page's `earlierMessagesUrl`, rather than build them. They're relative to the
  API's base URL, so append them to it, including any path it has, rather than
  resolving them against its host
- show a message's blocks in order, showing a component block's
  `fallbackContent` if it can't render its kind, or nothing if it has none,
  and a fallback block's `content`
- treat a field that's left out as having no value
- ignore response fields it doesn't recognise, so fields can be added without a
  new version

When it streams the assistant message, a client is expected to:

- expect the stream to open with `invokeStartedEvent` and end with exactly one
  of `invokeSucceededEvent` or `invokeFailedEvent`
- group a streamed block's events by `blockId`, as several blocks can be open
  at once
- add each text delta to the end of its block's text
- replace a component block's data with each snapshot, which may be
  incomplete, and take the block in `componentBlockEndedEvent` as the
  complete, valid block
- on `invokeFailedEvent`, show its `content` if it has some, and offer to send
  the message again, as nothing from the failed invocation is stored
- take a message's `messageId` and `addedAt` from its update, for deep links,
  ordering and any time shown. A user message update means the server has
  received the message, though it may not have stored it yet
- show the feedback link once an assistant message update gives `feedbackUrl`
- on a `guardrailTriggered` update, clear the assistant message streamed so far
  if `clearAssistantMessage` is true. That ends any block still streaming, so
  ignore any later events for it, as the agent may already have sent them

An error has the HTTP status code as `status`, and an `errorType` that says
whether it's a validation error with `details`.

## Modelling rules

- Every object a client needs to identify on its own has a `type`, such as
  `conversation`. Objects within one that has a type don't need one.
- An object can have one subtype, in a field named after its type, such as a
  message's `messageType`. Where a type has a subtype, every object of that
  type has one, so none is left non-specific. Needing a second subtype is a
  sign a type is too broad.
- A field with no value is left out, rather than set to `null`. An optional
  array that's given isn't empty, so an empty one can't mean something
  different from one that's left out.
- A stream event's name ends in `Event`, such as `invokeStartedEvent`, to tell
  it apart from an object it carries. Its JSON has a `type` of the same name as
  the Server-Sent Event, so it can be handled without the event around it.
- Events of one kind share a `type` and have a subtype, as other objects do,
  such as an `updateEvent` with an `updateType` of `userMessage`.
- Text is a `TextContent` object, rather than a string, so it can carry more
  later, such as citations. It has one format, as text in several formats at
  once would be a niche need.
- Ids are UUIDs from the server, except where another system gives them, such
  as the agent's `invokeId`.
- The API's links to itself are relative to its base URL, so they work however
  it's deployed. They're in the version the client requested, even for a
  conversation started with another one. Links elsewhere, such as a source,
  are absolute.
- Times are ISO 8601 in UTC.
- A response object may have fields its schema doesn't list, so fields can be
  added without a new version. Its schema is a `z.object()`, which the
  OpenAPI document shows as allowing fields it doesn't list, while our code
  drops them when parsing. A request object is strict, so the API rejects
  fields it doesn't know.

## Extending

Prefer extending what's there to adding new structure. The main routes are:

- **A new kind of component block**, for a new component. Add it to the
  `ComponentBlock` union in `src/schemas/blocks.ts`, with `fallbackContent`
  where it has a text version, in a new version.
- **A new kind of input**, such as a response to a component or an upload. Add
  it to the `CreateMessageRequest` union in `src/schemas/message-inputs.ts`,
  and any block it's stored as to the user message's blocks, in a new version.
- **A new stream event**, such as for what the agent is doing. Add it in
  `src/schemas/events/`, name it in `events/index.ts`, and give it an example,
  in a new version.
- **A new sender**, such as the system. Add a `messageType` to the `Message`
  union.
- **More in text**, such as citations, through `TextContent` and the text
  block events.
- **A new endpoint**, which is additive.
- **Something the API's shape can't take**, such as messages the assistant
  sends unprompted, which may need a new API under a prefix of its own.

A schema is registered with `registerSchema`, or `registerEventSchema` for a
stream event, and its module listed in `src/schemas/all.ts`. An event's
`emittedBy` says whether the agent emits it, to the API, the API emits it, to
clients, or both, the default. Only events the API emits are in the OpenAPI
documents. Run `scripts/generate-openapi-specs.sh` after any change, and commit
the documents it writes.
