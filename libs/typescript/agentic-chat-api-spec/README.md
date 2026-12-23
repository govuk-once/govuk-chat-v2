# Agentic Chat API Spec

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

[API design](docs/api-design.md) sets out the API's scope, principles and
conventions.

## Library scope

This library contains the API specification, schemas to validate what goes
into and comes out of the API, and helper functions for working with the
specification. It's there to make it easy for everything involved in the API,
both the API itself and its clients, to follow the specification.

It isn't the API, or a client of it. Code that does the work, such as handling
requests, storing conversations or showing messages, belongs elsewhere.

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

`getSchema` is typed as the schema registered with that name, and only
accepts names that are registered. To check an object you build against a
schema, such as a response body, use `SchemaOf` with Zod's `z.input`:

```ts
import type { SchemaOf } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';

return {
  id: conversationId,
  type: 'conversation',
  messagesUrl: `/agentic-chat/v1/conversations/${conversationId}/messages`,
} satisfies z.input<SchemaOf<'Conversation'>>;
```

What type you get depends on whether a name has one schema or several:

- **One schema in every version.** You get that schema's exact type, whichever
  version you give.
- **Different schemas in different versions.** A version only known at
  runtime, such as one from `supportedApiVersion`, gives a schema of any of
  them: `parse` returns a union of their types, and `satisfies` accepts an
  object that matches any one of them. To check against one version's
  schema, name it:

  ```ts
  } satisfies z.input<SchemaOf<'Conversation', typeof V1>>;
  ```

Build a URL to give a client, such as a conversation's `messagesUrl`, by the
`operationId` its OpenAPI document gives. Build it in the version the client
asked for:

```ts
import { buildUrl } from '@govuk-chat-v2/agentic-chat-api-spec';

const messagesUrl = buildUrl('listMessages', { apiVersion, conversationId });
```

Get the text to show in place of a component block, such as to make a fallback
block, from its `fallbackContent`. If `fallbackContent` is a JSON Pointer, it
resolves it against the block, as the version's `TextContent`. It's `undefined`
if the block has none:

```ts
import { resolveFallbackContent } from '@govuk-chat-v2/agentic-chat-api-spec';

const content = resolveFallbackContent(componentBlock, apiVersion);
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
