import dedent from 'dedent';
import { z } from 'zod';
import { createDocument } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { apiEventSchemas, getSchema } from '../schemas/index.ts';
import { errorResponses } from './errors.ts';

export function buildOpenApiDocument(apiVersion: ApiVersion) {
  const schema = (name: string) => getSchema(name, apiVersion);
  const cacheableResponseHeaders = z.object({
    vary: z.literal('api-version').meta({
      id: 'VaryApiVersionHeader',
      description: 'The response depends on the api-version header.',
    }),
  });
  const errors = errorResponses(apiVersion);
  const commonErrors = {
    '401': errors.unauthorized,
    '422': errors.unprocessableContent,
    '429': errors.tooManyRequests,
    '500': errors.internalServerError,
  };

  const commonHeaderParameters = z.object({
    'end-user-id': schema('EndUserIdHeader'),
    'api-version': schema('ApiVersionHeader'),
  });

  const apiEvents = apiEventSchemas(apiVersion);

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
      .meta({ title: streamEventTitle(payload) });

  return createDocument(
    {
      openapi: '3.2.0',
      info: {
        title: 'GOV.UK Chat - Agentic Chat API',
        description: dedent`
          An experimental API for GOV.UK Chat v2, exploring an alternative to
          AG-UI. It takes inspiration from AG-UI, but is stateful, and gives
          clients a tight contract tailored to GOV.UK Chat.

          ## Versioning

          Versions are named by release date, such as \`2026-12-14\`. Send the
          version your client was built for in the \`api-version\` header.
          Without it, you get the default version, which changes as new
          versions are released.

          These changes are additive, so they're made in every supported
          version:

          - new endpoints
          - new optional parameters, headers and request fields
          - new response fields and headers

          Your client should ignore response fields it doesn't recognise.

          Any other change comes in a new version, such as removing or renaming
          a field, changing its type, adding a required field or tightening
          validation. So do new kinds of block, component block, input and
          stream event, as a client can only show the kinds it knows.
        `,
        version: apiVersion,
        license: { name: 'MIT', identifier: 'MIT' },
      },
      components: {
        schemas: Object.fromEntries(apiEvents),
      },
      paths: {
        '/agentic-chat/conversations': {
          post: {
            operationId: 'createConversation',
            summary: 'Create a conversation',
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
        '/agentic-chat/conversations/{conversationId}': {
          get: {
            operationId: 'showConversation',
            summary: 'Show a conversation',
            requestParams: {
              path: z.object({ conversationId: schema('ConversationIdPath') }),
              header: commonHeaderParameters,
            },
            responses: {
              '200': {
                description: 'The conversation.',
                headers: cacheableResponseHeaders,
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
        '/agentic-chat/conversations/{conversationId}/messages': {
          get: {
            operationId: 'listMessages',
            summary: "List a conversation's messages",
            requestParams: {
              path: z.object({ conversationId: schema('ConversationIdPath') }),
              query: z.object({ cursor: schema('CursorQuery').optional() }),
              header: commonHeaderParameters,
            },
            responses: {
              '200': {
                description: 'A page of messages.',
                headers: cacheableResponseHeaders,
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
            summary: 'Add a message and stream the assistant message',
            description: dedent`
              Adds the user's message to the conversation, invokes the agent
              with it, and streams the assistant message as Server-Sent Events.

              A stream opens with \`invokeStartedEvent\` and ends with exactly
              one of \`invokeSucceededEvent\` or \`invokeFailedEvent\`. In
              between come:

              - block events, which build the assistant message as blocks, each
                sent whole or streamed as it's generated. They're the blocks the
                message is stored with, so a client renders it the same way when
                it's fetched later as an earlier message.
              - update events, which share the type \`updateEvent\` and report
                changes of state while the message is generated, or as a side
                effect of it. They aren't part of the message. A client can use
                them to update metadata, such as a message's id, or make other
                changes to its interface. Each one's \`updateType\` names the
                kind of state change, so a client knows how to apply its data.

              Events reporting what the agent is doing while it works aren't
              defined yet.
            `,
            requestParams: {
              path: z.object({ conversationId: schema('ConversationIdPath') }),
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
              ...commonErrors,
            },
          },
        },
        '/agentic-chat/conversations/{conversationId}/messages/{messageId}/feedback':
          {
            post: {
              operationId: 'createFeedback',
              summary: 'Add feedback to a message',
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
  jsonSchema.additionalProperties = {};
}

// Several updates share the type updateEvent, so each is told apart in API
// references by its updateType too.
function streamEventTitle(payload: z.ZodObject): string {
  const { type, updateType } = payload.shape;
  return updateType instanceof z.ZodLiteral
    ? `${type.value}: ${updateType.value}`
    : type.value;
}
