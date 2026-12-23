import dedent from 'dedent';
import { z } from 'zod';
import { createDocument } from 'zod-openapi';

import { pathTemplate, type OperationId } from '../api-urls.ts';
import { apiVersionStatus, apiVersionSummary } from '../api-version-helpers.ts';
import { API_VERSION_STATUSES } from '../api-version-statuses.ts';
import type { ApiVersion } from '../api-versions.ts';
import {
  apiEventSchemas,
  getSchema,
  type SchemaName,
} from '../schemas/index.ts';
import { errorResponses } from './errors.ts';

export function buildOpenApiDocument(apiVersion: ApiVersion) {
  const schema = <Name extends SchemaName>(name: Name) =>
    getSchema(name, apiVersion);
  const path = (operationId: OperationId) =>
    pathTemplate(operationId, apiVersion);
  const errors = errorResponses(apiVersion);
  const status = apiVersionStatus(apiVersion);
  const summary = apiVersionSummary(apiVersion);
  const commonErrors = {
    '401': errors.unauthorized,
    '422': errors.unprocessableContent,
    '429': errors.tooManyRequests,
    '500': errors.internalServerError,
  };

  const commonHeaderParameters = z.object({
    'end-user-id': schema('EndUserIdHeader'),
  });

  const apiEvents = apiEventSchemas(apiVersion);

  const eventTitle = (payload: z.ZodObject) =>
    payload.meta()?.title ?? payload.shape.type.value;

  // Links an event's title to its page in the API reference. Redoc, in
  // @redocly/cli 2.92.0, routes a schema's page by the
  // schemaDefinitionsTagName in redocly.yaml and the schema's name, lowercased.
  const eventLink = (title: string) => {
    const name = [...apiEvents].find(
      ([, payload]) => eventTitle(payload) === title,
    )?.[0];
    if (!name) {
      throw new Error(`API version ${apiVersion} has no ${title} event`);
    }
    return `[\`${title}\`](#/schemas/${name.toLowerCase()})`;
  };

  // A Server-Sent Event, with its event payload as JSON text in data, as SSE
  // carries only text. The payload is named in components, as only a $ref
  // to it is given here.
  const streamEvent = (name: string, payload: z.ZodObject) =>
    z
      .object({
        event: payload.shape.type,
        data: z.string().meta({
          contentMediaType: 'application/json',
          contentSchema: { $ref: `#/components/schemas/${name}` },
          examples: payload
            .meta()
            ?.examples?.map((example) => JSON.stringify(example)),
        }),
      })
      .meta({ title: eventTitle(payload) });

  return createDocument(
    {
      openapi: '3.2.0',
      info: {
        title: 'GOV.UK Chat - Agentic Chat API',
        summary: 'Client API for interacting with GOV.UK Chat V2',
        description: dedent`
          The API for clients, such as the GOV.UK app, to interact with
          [GOV.UK Chat v2](https://github.com/govuk-once/govuk-chat-v2) on
          behalf of their end users. It takes inspiration from AG-UI, but is
          stateful, and gives clients a tight contract tailored to GOV.UK
          Chat.

          ## Getting started

          A typical conversation goes:

          1. Create a conversation with
             \`POST /agentic-chat/v${apiVersion}/conversations\`.
          2. Add the end user's message with
             \`POST /agentic-chat/v${apiVersion}/conversations/{conversationId}/messages\`.
             The response streams the assistant message back as it's
             generated.
          3. Let the end user give feedback on an assistant message with
             \`POST /agentic-chat/v${apiVersion}/conversations/{conversationId}/messages/{messageId}/feedback\`.

          When the end user comes back to a conversation, list its messages
          with
          \`GET /agentic-chat/v${apiVersion}/conversations/{conversationId}/messages\`.

          ## Streaming

          Adding a message responds with Server-Sent Events. The status code
          is sent before the stream starts, so a \`200\` only means nothing
          went wrong before then: a later error arrives as an event.

          Each message carries an \`idempotencyKey\`, so that a retried
          request isn't processed twice.

          ## Errors

          An error response has a JSON body with \`type: "error"\` and an
          \`errorType\`: \`general\`, or \`validation\` with the problems in
          \`details\`. Act on the response's status code, and don't show or
          parse its \`message\`, which is for developers.

          Some errors, such as \`401\`, come from in front of the API and have
          a different body.

          ## Rate limits

          Requests over a rate limit receive \`429\`. Retry them with
          exponential backoff.

          ## Versioning

          This is version ${apiVersion}: ${summary}.

          This version's status is **${status}**.
          ${API_VERSION_STATUSES[status]}

          Versions are numbered, such as \`1\`. Request the version your
          client was built for in the path, as in
          \`/agentic-chat/v1/conversations\`.

          These changes are additive, so they're made in every supported
          version:

          - new endpoints
          - new optional parameters, headers and request fields
          - new response fields and headers
          - new kinds of block, component block and stream event that only
            come in response to an optional request field

          Your client should ignore response fields it doesn't recognise.

          Once a version is stable, any other change comes in a new version,
          such as removing or renaming a field, changing its type, adding a
          required field or tightening validation. So do other new kinds of
          block, component block and stream event, as a client can only show
          the kinds it knows.
        `,
        contact: {
          name: 'Government Digital Service',
          url: 'https://github.com/govuk-once/govuk-chat-v2',
        },
        version: String(apiVersion),
        'x-status': status,
        license: { name: 'MIT', identifier: 'MIT' },
      },
      tags: [
        {
          name: 'Conversations',
          description:
            'A representation of a conversation between an end user and an assistant.',
        },
        {
          name: 'Messages',
          description:
            'The messages in a conversation, told apart by who sent them.',
        },
        {
          name: 'Feedback',
          description:
            'An end user providing a reaction to an assistant message.',
        },
      ],
      components: {
        schemas: Object.fromEntries(apiEvents),
      },
      paths: {
        [path('createConversation')]: {
          post: {
            operationId: 'createConversation',
            tags: ['Conversations'],
            summary: 'Create a conversation',
            description: dedent`
              Starts a new, empty conversation for the end user. The request
              body is an empty JSON object.
            `,
            requestParams: {
              header: commonHeaderParameters,
            },
            requestBody: {
              content: {
                'application/json': {
                  schema: schema('CreateConversationRequest'),
                },
              },
            },
            responses: {
              '201': {
                description: 'The conversation created.',
                content: {
                  'application/json': {
                    schema: schema('Conversation'),
                  },
                },
              },
              '415': errors.unsupportedMediaType,
              ...commonErrors,
            },
          },
        },
        [path('showConversation')]: {
          get: {
            operationId: 'showConversation',
            tags: ['Conversations'],
            summary: 'Show a conversation',
            description:
              'Returns a conversation, with the URL of its messages.',
            requestParams: {
              path: schema('ConversationPathParameters'),
              header: commonHeaderParameters,
            },
            responses: {
              '200': {
                description: 'The conversation.',
                content: {
                  'application/json': {
                    schema: schema('Conversation'),
                  },
                },
              },
              '404': errors.notFound,
              ...commonErrors,
            },
          },
        },
        // Shared by listMessages and createMessage.
        [path('listMessages')]: {
          get: {
            operationId: 'listMessages',
            tags: ['Messages'],
            summary: "List a conversation's messages",
            description: dedent`
              Returns a page of a conversation's messages, oldest first. Without
              a cursor, it's the page of latest messages.

              To page back through the conversation, follow the page's
              \`earlierMessagesUrl\`, and to page forward again, its
              \`laterMessagesUrl\`. A client should follow these URLs as they
              are, rather than build its own, as their cursors are opaque.
            `,
            requestParams: {
              path: schema('ConversationPathParameters'),
              query: z.object({ cursor: schema('CursorQuery').optional() }),
              header: commonHeaderParameters,
            },
            responses: {
              '200': {
                description: 'A page of messages.',
                content: {
                  'application/json': {
                    schema: schema('MessagesPage'),
                  },
                },
              },
              '404': errors.notFound,
              ...commonErrors,
            },
          },
          post: {
            operationId: 'createMessage',
            tags: ['Messages'],
            summary: 'Add a message and stream the assistant message',
            description: dedent`
              Adds the user's message to the conversation, invokes the agent
              with it, and streams the assistant message as Server-Sent Events.

              The HTTP status code is sent before events are streamed so a 200
              response does not mean the request did not error, it merely means
              there were no errors before starting the stream.

              To avoid accidentally processing the same message twice, clients
              provide an \`idempotencyKey\` field, messages in a conversation
              that have previously been accepted with this key are rejected for
              24 hours with a 409 response. On a 409, a client should reload the
              conversation's messages, as the message is probably already in it.

              A 423 response means the conversation is already processing a
              message. A client should retry the request with exponential
              backoff.

              A client is expected to use this stream of events to progressively
              render an assistant message. The events come in this order:

              1. ${eventLink('invokeStartedEvent')}, once the agent is invoked.
              2. ${eventLink('updateEvent: userMessage')}, with the user
                 message's id and when it was added.
              3. ${eventLink('updateEvent: assistantMessage')}, with the
                 assistant message's id and when it was added.
              4. Block events, which build the assistant message. A client
                 renders its blocks top to bottom in the order they started.
                 Each block is sent whole, as a ${eventLink('textBlockEvent')} or
                 ${eventLink('componentBlockEvent')}, or streamed as it's
                 generated:
                 - a text block as a ${eventLink('textBlockStartedEvent')},
                   then one or more ${eventLink('textBlockDeltaEvent')} events to
                   append to its text, then a ${eventLink('textBlockEndedEvent')}
                 - a component block as a
                   ${eventLink('componentBlockStartedEvent')}, then
                   one or more ${eventLink('componentBlockSnapshotEvent')}
                   events, each replacing its data so far, then a
                   ${eventLink('componentBlockEndedEvent')} with the whole block

                 Along the way, a
                 ${eventLink('updateEvent: guardrailTriggered')} reports that a
                 guardrail blocked a message, and may ask the client to clear
                 the assistant message streamed so far.
              5. ${eventLink('updateEvent: assistantMessage')} again, with the
                 message's \`feedbackUrl\` once it's stored.
              6. ${eventLink('invokeSucceededEvent')}.

              If something goes wrong, the stream ends early with
              ${eventLink('invokeFailedEvent')}, which may contain a message to
              render to the end user. A client should then invite them to try
              again, and send the request again with the same
              \`idempotencyKey\`.
            `,
            requestParams: {
              path: schema('ConversationPathParameters'),
              header: commonHeaderParameters,
            },
            requestBody: {
              content: {
                'application/json': {
                  schema: schema('CreateMessageRequest'),
                },
              },
            },
            responses: {
              '200': {
                description: 'The assistant message, as a stream of events.',
                content: {
                  'text/event-stream': {
                    itemSchema: z.union(
                      [...apiEvents].map(([name, payload]) =>
                        streamEvent(name, payload),
                      ),
                    ),
                  },
                },
              },
              '404': errors.notFound,
              '409': errors.conflict,
              '415': errors.unsupportedMediaType,
              '423': errors.locked,
              ...commonErrors,
            },
          },
        },
        [path('createFeedback')]: {
          post: {
            operationId: 'createFeedback',
            tags: ['Feedback'],
            summary: 'Add feedback to a message',
            description: dedent`
              Records the end user's reaction to an assistant message. A message
              takes one reaction, which can't be changed, so a second request
              gets a 409 response. An assistant message has a \`feedbackUrl\`
              until it has feedback.
            `,
            requestParams: {
              path: z.object({
                messageId: schema('MessageIdPath'),
                conversationId: schema('ConversationIdPath'),
              }),
              header: commonHeaderParameters,
            },
            requestBody: {
              content: {
                'application/json': {
                  schema: schema('CreateFeedbackRequest'),
                },
              },
            },
            responses: {
              '201': {
                description: 'A record of the feedback.',
                content: {
                  'application/json': {
                    schema: schema('Feedback'),
                  },
                },
              },
              '404': errors.notFound,
              '409': errors.conflict,
              '415': errors.unsupportedMediaType,
              ...commonErrors,
            },
          },
        },
      },
    },
    { override: makeNonStrictObjectsExtensible },
  );
}

// Documents z.object() schemas, which are neither strict nor loose, as
// allowing keys they don't list, so the API can add fields to responses
// without breaking clients. Application code uses z.object() rather than
// z.looseObject() so its types don't allow unknown keys, which would let
// misspelt keys pass type-checking.
function makeNonStrictObjectsExtensible({
  jsonSchema,
  zodSchema,
}: {
  jsonSchema: Record<string, unknown>;
  zodSchema: unknown;
}) {
  if (!(
    // Only z.object() has no catchall: z.strictObject() and
    // z.looseObject() set one.
    zodSchema instanceof z.ZodObject && zodSchema.def.catchall === undefined
  )) {
    return;
  }

  // Moved to the end, where a request schema has it, so a schema used in
  // both a request and a response renders the same, and zod-openapi doesn't
  // document it twice.
  delete jsonSchema.additionalProperties;
  // true means the same as {}, but the Redoc in @redocly/cli 2.92.0 invents
  // properties named property1 and property2 in its examples of an object
  // whose additionalProperties is a schema.
  jsonSchema.additionalProperties = true;
}
