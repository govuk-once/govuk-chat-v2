import { z } from 'zod';
import {
  createDocument,
  type oas32,
  type ZodOpenApiObject,
  type ZodOpenApiOverride,
  type ZodOpenApiResponseObject,
} from 'zod-openapi';
import { stringify } from 'yaml';
import { format, resolveConfig } from 'prettier';
import {
  ClientInputHeadersSchema,
  RunAgentInputSchema,
  ThreadTurnsPathParametersSchema,
  ThreadTurnsQuerySchema,
  TurnFeedbackBodySchema,
  TurnFeedbackPathParametersSchema,
} from '../schemas/client-input.ts';
import {
  ErrorResponseSchema,
  FeedbackRecordedSchema,
  TurnsPageSchema,
  ValidationErrorResponseSchema,
} from '../schemas/responses.ts';

export const OPENAPI_YAML_PATH = new URL('../../openapi.yaml', import.meta.url);

// API Gateway's own bodies, for the requests it rejects before a lambda runs.
const GatewayErrorResponseSchema = z
  .strictObject({ message: z.string() })
  .meta({
    id: 'GatewayError',
    description: "API Gateway's default error body.",
    example: { message: 'Unauthorized' },
  });

const GatewayAccessDeniedResponseSchema = z
  .strictObject({ Message: z.string() })
  .meta({
    id: 'GatewayAccessDenied',
    description:
      "API Gateway's body for a token it rejects, with a capitalised " +
      '`Message`.',
    example: { Message: 'Access Denied' },
  });

function jsonResponse(
  description: string,
  schema: z.ZodType,
  id?: string,
): ZodOpenApiResponseObject {
  return { id, description, content: { 'application/json': { schema } } };
}

const errorResponses = {
  unauthorized: jsonResponse(
    'The access token is missing, is not a token, or lacks the ' +
      '`chat-api/invoke` scope. Returned by API Gateway.',
    GatewayErrorResponseSchema,
    'Unauthorized',
  ),
  forbidden: jsonResponse(
    "The access token's signature is not valid. Returned by API Gateway.",
    GatewayAccessDeniedResponseSchema,
    'Forbidden',
  ),
  threadNotFound: jsonResponse(
    'The thread does not exist for this end user, or has expired.',
    ErrorResponseSchema,
    'ThreadNotFound',
  ),
  unsupportedMediaType: jsonResponse(
    'The request body is not `application/json`.',
    ErrorResponseSchema,
    'UnsupportedMediaType',
  ),
  invalidBody: jsonResponse(
    'A header, parameter or the body failed validation. A body that is ' +
      'not valid JSON gets an error without `details`.',
    z.union([ValidationErrorResponseSchema, ErrorResponseSchema]),
    'InvalidBody',
  ),
  invalidParameters: jsonResponse(
    'A header or parameter failed validation.',
    ValidationErrorResponseSchema,
    'InvalidParameters',
  ),
  tooManyRequests: jsonResponse(
    'A rate limit was exceeded. Returned by WAF or API Gateway.',
    ErrorResponseSchema,
    'TooManyRequests',
  ),
  internalError: jsonResponse(
    'An unexpected error.',
    ErrorResponseSchema,
    'InternalError',
  ),
};

const gatewayErrors = {
  '401': errorResponses.unauthorized,
  '403': errorResponses.forbidden,
  '429': errorResponses.tooManyRequests,
  '500': errorResponses.internalError,
};

// TODO: CHAT-1403 will describe each AG-UI event the stream relays. Until
// then, an event is only described as JSON with a type.
const agentEventStreamItem: oas32.SchemaObject = {
  type: 'object',
  required: ['data'],
  properties: {
    data: {
      type: 'string',
      description:
        'An [AG-UI event](https://docs.ag-ui.com/concepts/events), as JSON.',
      contentMediaType: 'application/json',
      contentSchema: {
        type: 'object',
        required: ['type'],
        properties: { type: { type: 'string', example: 'RUN_STARTED' } },
      },
    },
  },
};

const threadsTag = 'Threads';

const openApiDocument: ZodOpenApiObject = {
  openapi: '3.2.0',
  info: {
    title: 'GOV.UK Chat API',
    version: '1.0.0',
    description:
      'Lets a client converse with GOV.UK Chat on behalf of its end users.',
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
      description: "An end user's conversation with GOV.UK Chat.",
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
          '415': errorResponses.unsupportedMediaType,
          '422': errorResponses.invalidBody,
          ...gatewayErrors,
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
          '404': errorResponses.threadNotFound,
          '422': errorResponses.invalidParameters,
          ...gatewayErrors,
        },
      },
    },
    '/v1/threads/{threadId}/turns/{turnId}/feedback': {
      post: {
        operationId: 'giveTurnFeedback',
        tags: [threadsTag],
        summary: 'React to an assistant turn',
        requestParams: {
          header: ClientInputHeadersSchema,
          path: TurnFeedbackPathParametersSchema,
        },
        requestBody: {
          required: true,
          content: { 'application/json': { schema: TurnFeedbackBodySchema } },
        },
        responses: {
          '201': jsonResponse(
            'The reaction was recorded.',
            FeedbackRecordedSchema,
          ),
          '404': jsonResponse(
            'The thread does not exist for this end user, or the turn is ' +
              'not in it, has expired or is a user turn.',
            ErrorResponseSchema,
          ),
          '409': jsonResponse(
            'The turn already has a reaction.',
            ErrorResponseSchema,
          ),
          '415': errorResponses.unsupportedMediaType,
          '422': errorResponses.invalidBody,
          ...gatewayErrors,
        },
      },
    },
  },
};

// Zod adds its own regex beside formats such as uuid and date-time, which
// says nothing the format doesn't and makes the document hard to read.
const dropFormatPatterns: ZodOpenApiOverride = ({ jsonSchema }) => {
  if (jsonSchema.format && jsonSchema.pattern) {
    delete jsonSchema.pattern;
  }
};

export async function buildOpenApiYaml(): Promise<string> {
  const document = createDocument(openApiDocument, {
    override: dropFormatPatterns,
  });
  // Shared objects would otherwise become YAML anchors and aliases, which
  // few readers of the document would expect.
  const yaml = stringify(document, { aliasDuplicateObjects: false });
  const prettierConfig = await resolveConfig(OPENAPI_YAML_PATH);
  return format(yaml, {
    ...prettierConfig,
    filepath: OPENAPI_YAML_PATH.pathname,
  });
}
