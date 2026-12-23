# API design

## Scope

The Agentic Chat API lets clients offer GOV.UK Chat as a reactive chatbot: the
end user starts each exchange and the assistant replies.

The [GOV.UK app](https://www.gov.uk/guidance/download-the-govuk-app) is
expected to be the first client, but the API is built to support others, such
as web clients.

It isn't a broad API for everything in GOV.UK Chat, such as data insights or
user activity. It's limited to the data and interactions needed for the end
user's experience.

It can be extended, and it's decoupled from the agent behind it, so either can
change without the other. It may also need replacing, as AI products are moving
fast and this API may not keep up with everything.

Every path starts with `/agentic-chat`. This leaves room for a successor API,
or for other chat APIs with a different scope.

## Principles

- **Built for GOV.UK Chat.** It takes ideas from [AG-UI](https://ag-ui.com) and
  shapes them to GOV.UK Chat, so clients work with its own messages and
  components rather than a general agent framework.
- **Only what the conversation needs.** It carries what a client needs to show
  the conversation and its history, not a record of everything the agent did.
- **Explicit versioned contracts.** Each version uses purpose-built objects
  rather than generic ones, and says what each is for, so a client can be built
  from its version's spec alone.
- **Room to extend.** When adding to the API, consider how it could be extended
  later, so parts can be swapped or added as needs change.
- **Several versions at once.** Don't assume people can be made to update often.
  Clients on older versions should keep working until their version is retired,
  with fallback content for anything newer.

## Client expectations

- **The client is trusted** to say who the end user is.
- **The server gives clients ids and URLs**, so clients don't build them.
- **The API's URLs are relative to its base URL**, so it can be proxied or
  served under any path.
- **Clients support everything in their version.** A client handles every
  block type and stream event it receives in the version it uses. Fallback
  content only covers what's newer.
- **Requests are strict and responses are loose.** Requests with unknown fields
  are rejected, while responses can gain fields.

## Versioning

The API is built to support several versions at once from the start, even
while there's only one. This is because an evolving product in a native client
application is expected to have users on more than one version, at least for
some periods of time. The aim is to support two or three at a time.

Each version has a status, which says what clients can expect of it:

- **draft**: still being designed, and not available to clients
- **experimental**: may change in breaking ways without notice
- **stable**: won't change in breaking ways
- **deprecated**: still works, but planned to be removed
- **retired**: removed, and no longer works

The API gets a new version when a change would break an existing client,
following
[GitHub's rules on breaking changes](https://docs.github.com/en/rest/about-the-rest-api/breaking-changes).
For example, removing a field or changing its type needs a new version. A new
kind of block or event also needs one, because clients only handle what they
know about. The exception is one that an optional input flag turns on, so only
clients that send the flag receive it.

Other changes are additive, such as a new optional field. These go into every
supported version, and clients should ignore fields they don't recognise, so
anything clients must act on needs a new version.

The version is part of the path, such as `/agentic-chat/v1/conversations`, in
line with the
[GDS API technical and data standards](https://www.gov.uk/guidance/gds-api-technical-and-data-standards).

A version is a whole number. Additive changes don't need a new number, so minor
and patch numbers or dates would only add work. The spec's Git commit SHA gives
a more specific reference if one is needed.

A conversation can include messages from more than one version. When this
happens, a client on an older version gets fallback content in place of
anything newer, so every response still matches the schema of the version it
asked for.

## AG-UI inspired

[AG-UI](https://ag-ui.com) is an open protocol for connecting agents to user
interfaces. This API borrows its core idea of streaming, described in
[Stream events](#stream-events). The event ordering rules are based on AG-UI's
too.

The API isn't built on AG-UI, because:

- it's stateless, while GOV.UK Chat keeps conversations
- it reports far more of what the agent does than a client needs, and client
  teams would have to learn which parts to ignore
- it has no clear way to describe the components a client needs to render
- there'd be two versions to keep in step: AG-UI's and this API's

It could only have been a hybrid, following some of AG-UI and not the rest, so
the API is inspired by it instead.

Where a name means the same as in AG-UI, it's similar enough to recognise, but
different enough that the API isn't mistaken for AG-UI.

When the API needs to grow, AG-UI and other open standards are the first place
to look for ideas.

## Domain concepts

The API models a conversation between an end user and an assistant:

- An **end user** has conversations. Each end user only sees their own.
- A **conversation** is made up of a chronological list of messages. The server
  keeps conversations, so an end user can return to one later.
- A **message** is composed of **blocks**. This lets a message mix different
  kinds of content, such as text and components.
- **Fallback content** stands in for content a client's version doesn't
  support, so every client can still show something.
- An end user sends a **message input**, which becomes a user message, made of
  blocks. Message inputs are kept apart from blocks, because what an end user
  can send isn't the same as what a client can show.
- **Feedback** is a way for an end user to react to an assistant's message.
- **Stream events** communicate assistant messages and broader changes to
  application state in real time. See [Stream events](#stream-events).

Read the schema to learn more about their structure and purpose.

## Object modelling

Objects follow a few rules:

- An object a client needs to identify has a `type`, such as `conversation`.
  Each `type` is unique across the API. Objects nested in one that has a `type`
  don't need their own.
- A type can have subtypes. Where it does, every object of that type has one.
  - Subtypes allow objects of the same type to have distinct data structures.
  - Subtypes don't have subtypes of their own (sub-subtypes). If one seems
    needed, split the type into new types or rethink your modelling. The goal
    is for models to be simple concepts.
  - For consistency, the subtype field should be named after its type, such as
    a message's `messageType`. See [Stream events](#stream-events) for
    exceptions.
- Objects are designed to be extended without being made overly flexible. For
  example, a message request is one of a set of message input types, though
  only `textInput` exists for now. New kinds of message input, such as answers
  to a component or uploads, can join the set without changing the request's
  shape.
- A field with no value is left out rather than sent as `null`, and empty
  arrays are discouraged. This avoids two ways of saying something is absent.

Other conventions:

- Field names and string identifiers are camelCase, such as `messageType` and
  `userMessage`.
- Field names end in a suffix that says what they hold: `At` for times, `Url`
  for links and `Id` for references, such as `addedAt`, `messagesUrl` and
  `blockId`.
- Ids created by the API are UUIDs. Ids that come from another component, such
  as the agent, keep that component's format.
- Times are ISO 8601 in UTC.

## Stream events

Sending a message returns the assistant's reply as a stream of JSON events,
using
[Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html).
Events follow AG-UI's
[Start-Content-End pattern](https://docs.ag-ui.com/concepts/events), and
several pieces of content can be open at once. AG-UI reports what the agent is
doing and leaves the client to work out what to show. Here, each event tells
whoever receives it, the API or a client, what to do.

Events fall into a few groups:

- **Invoke events** mark the start and end of the agent running, like AG-UI's
  run events.
- **Block events** stream the content that makes up a message block. Each has a
  `blockId`, so a client can tell blocks apart. A block streams in one of two
  ways:
  - **Deltas** send content in pieces, and the client joins them together. This
    suits text.
  - **Snapshots** send the latest state, replacing the one before. This suits
    embedded JSON, such as a component's data. JSON can't be parsed in pieces,
    so each snapshot is valid JSON that a client can render straight away. A
    snapshot may be incomplete, so the ended event carries the whole, valid
    block.
- **Update events** report changes to application state, such as a message
  being assigned a server-side id, or a guardrail being triggered.

Every event's `type` ends in `Event`. Its subtype field isn't always named after
the event type, for one of two reasons:

- Consistency with the object the event represents:
  `{ "type": "componentBlockStartedEvent", "componentBlockType": "sourcesSummary" }`
  uses the same subtype field as the component block it ultimately represents.
- Readability: update events use `updateType` rather than `updateEventType`, as
  it's easier to read, such as
  `{ "type": "updateEvent", "updateType": "guardrailTriggered" }`.

Not all events come from the agent. The server sends some, such as when a
message is assigned an id. Some agent events are only for the server and aren't
passed on to clients.

A reply is all or nothing. If it fails, nothing is stored, and the end user can
send the message again.
