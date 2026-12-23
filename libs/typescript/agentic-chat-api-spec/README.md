# Agentic Chat API Spec

> [!WARNING]
> This is an experimental idea. The API may change at any time, and may never
> be used.

The Agentic Chat API is how a client, such as the GOV.UK app, talks to
GOV.UK Chat on behalf of its end users: starting conversations, sending
messages and receiving the assistant's replies as a stream.

This library holds the API's versions and schemas, defined with Zod, and
generates an OpenAPI document for each version, so that several clients can
share them.

Key points:

- **The API is versioned so it can change safely.** Clients built for an earlier
  stable version keep working, and can be given fallback content for anything
  newer they cannot show.
- **The assistant message is streamed as it is generated.** Text arrives in
  pieces and components as snapshots, so the interface can update straight away.
  Each stream ends by saying whether it succeeded or failed.
- **Clients are left with little to interpret.** Each version defines every
  response, event and block a client can receive, and what each one is for.
- **It is designed to grow to support more than text.** New kinds of user input
  and new generative UI components can be added without changing how messages
  are structured.
- **It draws on [AG-UI](https://ag-ui.com), an open protocol for connecting
  agents to user interfaces.** Unlike AG-UI, the server keeps the conversation,
  and the events are limited to what a user interface needs, rather than
  everything the agent does.
- **It is built for a reactive experience, where the user starts each
  exchange.** A [proactive
  agent](https://www.langchain.com/blog/what-weve-learned-building-proactive-agents),
  which acts without being asked, would need a different API.

[The design](docs/design.md) TODO explain what it contains

## API specification

Each version of the API is described by an OpenAPI document in
[`openapi/`](openapi/), named after the version.
[`openapi/default.yaml`](openapi/default.yaml) is the default version's.

To browse a version as an API reference, run:

```
./scripts/open-api-reference.sh [<version>]
```

It opens the default version if you don't give one.

The API reference for every version is published to GitHub Pages at
<https://govuk-once.github.io/govuk-chat-v2/>, which opens the default
version's, from `main` whenever the spec changes. To build the site that's
published, run:

```
./scripts/build-api-reference.sh <output-directory>
```

## Usage

TypeScript code can use the library to work with a version's schemas. Look
them up by version, so a request is always checked against the version in use.

Get the version from a request's path, such as `v1` in
`/agentic-chat/v1/conversations`. It throws for a version clients can't use,
as API Gateway only has routes for the supported versions:

```ts
import { supportedApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';

const apiVersion = supportedApiVersion(pathParameters.apiVersion);
```

Validate a request body:

```ts
import { getSchema } from '@govuk-chat-v2/agentic-chat-api-spec';

const input = getSchema('CreateMessageRequest', apiVersion).parse(body);
```

`getSchema` is typed as the version's schema with that name, and only
accepts names the version has.

Parse an event with its version's schema of every event the agent sends,
from `getAgentEventSchema`, or of every event the API sends a client, from
`getApiEventSchema`:

```ts
import { getAgentEventSchema } from '@govuk-chat-v2/agentic-chat-api-spec';

const result = getAgentEventSchema(apiVersion).safeParse(data);
```

Build a URL to give a client, such as a conversation's `messagesUrl`, by its
route key, the `operationId` its OpenAPI document gives. Build it in the
version the client asked for. Its `path` and `query` are typed by the route's
parameters:

```ts
import { buildUrl } from '@govuk-chat-v2/agentic-chat-api-spec';

const earlierMessagesUrl = buildUrl('listMessages', {
  path: { apiVersion, conversationId },
  query: { cursor },
});
```

Get the text to show in place of a component block, such as to make a fallback
block, from its `fallbackContent`. If `fallbackContent` is a JSON Pointer, it
resolves it against the block, as the version's `TextContent`. It's `undefined`
if the block has none:

```ts
import { resolveFallbackContent } from '@govuk-chat-v2/agentic-chat-api-spec';

const content = resolveFallbackContent(componentBlock, apiVersion);
```

### Types

Look up a schema's types by its name:

- `SchemaInfer<Name>`: its type, as Zod's `z.infer` gives it, such as for
  a response body you build or a block read from storage
- `SchemaOf<Name>`: the Zod schema itself, as `getSchema` returns it

And an event's by who sends it:

- `AgentEvent`: any event the agent sends, once parsed
- `ApiEvent`: any event the API sends a client, as it's built

Check an object you build against one, so a misspelt or missing field is a
type error:

```ts
import type { SchemaInfer } from '@govuk-chat-v2/agentic-chat-api-spec';

return {
  id: conversationId,
  type: 'conversation',
  messagesUrl: `/agentic-chat/v1/conversations/${conversationId}/messages`,
} satisfies SchemaInfer<'Conversation'>;
```

Narrow an event type to one event by its `type`, or an update by its
`updateType`:

```ts
import type {
  AgentEvent,
  ApiEvent,
} from '@govuk-chat-v2/agentic-chat-api-spec';

type TextBlockDelta = Extract<AgentEvent, { type: 'textBlockDeltaEvent' }>;
type UserMessageUpdate = Extract<ApiEvent, { updateType: 'userMessage' }>;
```

#### In one version

Each type takes a version as its last argument. Use `DefaultApiVersion` for
the default version, so the code moves on to the next when it becomes the
default, or a version's number to stay on it:

```ts
import type {
  AgentEvent,
  DefaultApiVersion,
  SchemaInfer,
} from '@govuk-chat-v2/agentic-chat-api-spec';

type Block = SchemaInfer<'Block', DefaultApiVersion>;
type DefaultAgentEvent = AgentEvent<DefaultApiVersion>;
type V1Block = SchemaInfer<'Block', 1>;
```

A schema only some versions have, such as one a later version adds, can
only be looked up in those versions.

#### Across versions

Without a version, each type is across every version. Use it in code that
handles a version only known at runtime, such as the one a request asks
for, as it may get any of them. There's only one version for now, so it's
the same as that version's type.

Once a schema differs between versions, its type across versions is a
union of each version's: `parse` gives any of them, and an object that
matches any one of them satisfies `SchemaInfer`. The event types are a
union of every version's events in the same way. A name must be in every
version to be looked up across them.

## Development

Check code is suitable for committing with:

```
./scripts/dev-checks.sh
```

The OpenAPI documents in `openapi/` are generated from the schemas, and CI fails
if the committed ones are out of date. Regenerate them after changing a schema
or endpoint, and commit the result:

```
./scripts/generate-openapi-specs.sh
```

## Further docs

- [Creating a new API version](docs/creating-a-new-api-version.md)
