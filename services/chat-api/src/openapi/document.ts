import { z } from 'zod';
import {
  createDocument,
  type oas32,
  type ZodOpenApiObject,
  type ZodOpenApiOverride,
  type ZodOpenApiResponseObject,
  type ZodOpenApiResponsesObject,
} from 'zod-openapi';
import { stringify } from 'yaml';
import {
  ClientInputHeadersSchema,
  MessageFeedbackBodySchema,
  MessageFeedbackPathParametersSchema,
  RunAgentInputSchema,
  ThreadMessagesPathParametersSchema,
  ThreadMessagesQuerySchema,
  ThreadTurnsPathParametersSchema,
  ThreadTurnsQuerySchema,
} from '../schemas/client-input.ts';
import {
  ErrorResponseSchema,
  FeedbackRecordedSchema,
  MessagesPageSchema,
  TurnsPageSchema,
  ValidationErrorResponseSchema,
} from '../schemas/responses.ts';
import { RelayedEventSchema } from '../schemas/agent-events.ts';

// API Gateway's own responses, which never reach a lambda.
const GatewayMessageSchema = z.strictObject({ message: z.string() }).meta({
  id: 'GatewayMessage',
  description: "API Gateway's default error body.",
  example: { message: 'Unauthorized' },
});

function jsonResponse(
  description: string,
  schema: z.ZodType,
  id?: string,
): ZodOpenApiResponseObject {
  return { id, description, content: { 'application/json': { schema } } };
}

const unauthorized = jsonResponse(
  'The access token is missing, invalid, expired or lacks the ' +
    '`chat-api/invoke` scope. Returned by API Gateway.',
  GatewayMessageSchema,
  'Unauthorized',
);

const unsupportedMediaType = jsonResponse(
  'The request body is not `application/json`.',
  ErrorResponseSchema,
  'UnsupportedMediaType',
);

const invalidBody = jsonResponse(
  'The request failed validation. A body that is not valid JSON gets an ' +
    'error without `details`.',
  z.union([ValidationErrorResponseSchema, ErrorResponseSchema]),
  'InvalidBody',
);

const invalidParameters = jsonResponse(
  'A header or parameter failed validation.',
  ValidationErrorResponseSchema,
  'InvalidParameters',
);

const threadNotFound = jsonResponse(
  'The thread does not exist for this end user, or has expired.',
  ErrorResponseSchema,
  'ThreadNotFound',
);

const commonErrors = {
  '401': unauthorized,
  '429': jsonResponse(
    'A rate limit was exceeded. Returned by WAF or API Gateway.',
    ErrorResponseSchema,
    'TooManyRequests',
  ),
  '500': jsonResponse(
    'An unexpected error.',
    ErrorResponseSchema,
    'InternalError',
  ),
} satisfies ZodOpenApiResponsesObject;

// Each SSE event carries one AG-UI event as JSON in its data field.
const agentEventStreamItem: oas32.SchemaObject = {
  type: 'object',
  required: ['data'],
  properties: {
    data: {
      type: 'string',
      contentMediaType: 'application/json',
      contentSchema: { $ref: '#/components/schemas/AgentEvent' },
    },
  },
};

const threadsTag = 'Threads';

export const openApiDocument: ZodOpenApiObject = {
  openapi: '3.2.0',
  info: {
    title: 'GOV.UK Chat API',
    version: '1.0.0',
    description:
      'Lets a client converse with GOV.UK Chat on behalf of its end users.',
    license: { name: 'MIT', identifier: 'MIT' },
  },
  servers: [
    {
      url: 'https://{restApiId}.execute-api.{region}.amazonaws.com/{stage}',
      variables: {
        restApiId: { default: 'example' },
        region: { default: 'eu-west-1' },
        stage: { default: 'dev' },
      },
    },
  ],
  tags: [
    {
      name: threadsTag,
      description:
        "An end user's conversation with GOV.UK Chat, and its messages.",
    },
  ],
  security: [{ cognito: ['chat-api/invoke'] }],
  components: {
    securitySchemes: {
      cognito: {
        type: 'oauth2',
        description:
          'Cognito client credentials. The token endpoint is the ' +
          "`TokenEndpoint` output of the environment's ChatApiStack.",
        flows: {
          clientCredentials: {
            tokenUrl:
              'https://example.auth.eu-west-1.amazoncognito.com/oauth2/token',
            scopes: { 'chat-api/invoke': 'Invoke the Chat API' },
          },
        },
      },
    },
    schemas: { AgentEvent: RelayedEventSchema },
  },
  paths: {
    '/v1/threads/invoke': {
      post: {
        operationId: 'invokeThread',
        tags: [threadsTag],
        summary: 'Send a message to a thread and stream the reply',
        requestParams: { header: ClientInputHeadersSchema },
        requestBody: {
          required: true,
          content: { 'application/json': { schema: RunAgentInputSchema } },
        },
        responses: {
          '200': {
            description:
              'A stream of AG-UI events, starting with `RUN_STARTED` and ' +
              'ending with `RUN_FINISHED` or `RUN_ERROR`.',
            content: {
              'text/event-stream': { itemSchema: agentEventStreamItem },
            },
          },
          '409': jsonResponse(
            'The thread is already running, or the run or message id has ' +
              'been used before on this thread.',
            ErrorResponseSchema,
          ),
          '415': unsupportedMediaType,
          '422': invalidBody,
          ...commonErrors,
        },
      },
    },
    '/v1/threads/{threadId}/messages': {
      get: {
        operationId: 'listThreadMessages',
        tags: [threadsTag],
        summary: "List a thread's messages",
        requestParams: {
          header: ClientInputHeadersSchema,
          path: ThreadMessagesPathParametersSchema,
          query: ThreadMessagesQuerySchema,
        },
        responses: {
          '200': jsonResponse('A page of messages.', MessagesPageSchema),
          '404': threadNotFound,
          '422': invalidParameters,
          ...commonErrors,
        },
      },
    },
    '/v1/threads/{threadId}/messages/{messageId}/feedback': {
      post: {
        operationId: 'giveMessageFeedback',
        tags: [threadsTag],
        summary: 'React to an assistant message',
        requestParams: {
          header: ClientInputHeadersSchema,
          path: MessageFeedbackPathParametersSchema,
        },
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: MessageFeedbackBodySchema },
          },
        },
        responses: {
          '201': jsonResponse(
            'The reaction was recorded.',
            FeedbackRecordedSchema,
          ),
          '404': jsonResponse(
            'The thread or message does not exist for this end user, has ' +
              'expired, or the message is a user message.',
            ErrorResponseSchema,
          ),
          '409': jsonResponse(
            'The message already has a reaction.',
            ErrorResponseSchema,
          ),
          '415': unsupportedMediaType,
          '422': invalidBody,
          ...commonErrors,
        },
      },
    },
    '/v1/threads/{threadId}/turns': {
      get: {
        operationId: 'listThreadTurns',
        tags: [threadsTag],
        summary: "List a thread's turns",
        requestParams: {
          header: ClientInputHeadersSchema,
          path: ThreadTurnsPathParametersSchema,
          query: ThreadTurnsQuerySchema,
        },
        responses: {
          '200': jsonResponse('A page of turns.', TurnsPageSchema),
          '404': threadNotFound,
          '422': invalidParameters,
          ...commonErrors,
        },
      },
    },
  },
};

const simplifySchema: ZodOpenApiOverride = ({ zodSchema, jsonSchema }) => {
  // AG-UI's schemas use z.custom() for open metadata objects, which has no
  // JSON Schema equivalent of its own.
  if (zodSchema._zod.def.type === 'custom') {
    jsonSchema.type = 'object';
  }
  // Zod adds its own regex for formats such as uuid and date-time, which
  // says nothing the format doesn't and makes the document hard to read.
  if (jsonSchema.format && jsonSchema.pattern) {
    delete jsonSchema.pattern;
  }
};

export function buildOpenApiYaml(): string {
  const document = createDocument(openApiDocument, {
    override: simplifySchema,
  });
  // Shared objects would otherwise become YAML anchors and aliases, which
  // few readers of the document would expect.
  return stringify(document, { aliasDuplicateObjects: false });
}
