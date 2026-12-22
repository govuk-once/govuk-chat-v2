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
  version keep working, and can be given fallback content for anything newer
  they cannot show.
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
./scripts/open-api-reference.sh [openapi/<version>.yaml]
```

It opens the default version if you don't give one.

## Usage

TypeScript code can use the library to work with a version's schemas. Look
them up by version, so a request is always checked against the version in use.

Parse the version from a request's path, such as `v1` in
`/agentic-chat/v1/conversations`. It's `undefined` for a version that isn't
supported, so the router can respond as it would to any unknown path:

```ts
import { parseApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';

const apiVersion = parseApiVersion(pathParameters.apiVersion);
```

Validate a request body:

```ts
import { getSchema } from '@govuk-chat-v2/agentic-chat-api-spec';

const input = getSchema('CreateMessageRequest', apiVersion).parse(body);
```

`getSchema` is typed as the schema registered with that name, and only
accepts names that are registered. For a schema's types, use `SchemaInput`
for what it accepts, such as a response body you build, and `SchemaOutput`
for what it gives once parsed:

```ts
import type { SchemaInput } from '@govuk-chat-v2/agentic-chat-api-spec';

return {
  id: conversationId,
  type: 'conversation',
  messagesUrl: `/agentic-chat/v1/conversations/${conversationId}/messages`,
} satisfies SchemaInput<'Conversation'>;
```

`AgentEvent` is an event the agent sends, once parsed, and `ApiEvent` one the
API sends a client, as it's built.

Each of these is for any version a schema is registered for, or for one
version if you name it, such as `SchemaInput<'Conversation', typeof V1>` or
`AgentEvent<CurrentApiVersion>`. A version only known at runtime, such as one
from `parseApiVersion`, gives a union across versions where a schema differs
between them.

Build a URL to give a client, such as a conversation's `messagesUrl`, by the
`operationId` its OpenAPI document gives. Build it in the version the client
asked for:

```ts
import { buildUrl } from '@govuk-chat-v2/agentic-chat-api-spec';

const messagesUrl = buildUrl('listMessages', { apiVersion, conversationId });
```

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

The types above look schemas up in `src/schemas/registered.generated.ts`,
which is generated from the registry in the same way. Regenerate it after
adding a schema or changing the versions or emitters it's registered for:

```
./scripts/generate-schema-types.sh
```
