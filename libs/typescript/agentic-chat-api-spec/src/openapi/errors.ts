import dedent from 'dedent';
import { z } from 'zod';
import type { ZodOpenApiResponseObject } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { getSchema } from '../schemas/index.ts';

// Built once per document, as zod-openapi registers a response with an id
// by the object, so another object with the same id is a duplicate.
export function errorResponses(apiVersion: ApiVersion) {
  const error = getSchema('HttpError', apiVersion);
  // Each has an example of its own, as the HttpError schema's example is of
  // one status.
  const errorResponse = (
    id: string,
    status: number,
    description: string,
    message: string,
  ): ZodOpenApiResponseObject => ({
    id,
    description,
    content: {
      'application/json': {
        schema: error,
        example: { type: 'error', status, errorType: 'general', message },
      },
    },
  });

  return {
    unauthorized: errorResponse(
      'Unauthorized',
      401,
      'The request has no valid access token, such as when it has expired.',
      'Unauthorized',
    ),
    notFound: errorResponse(
      'NotFound',
      404,
      dedent`
        The conversation or message doesn't exist, or belongs to another end
        user. The response is the same either way, so a client can't tell
        whether another end user's conversation exists.
      `,
      'Conversation not found',
    ),
    conflict: errorResponse(
      'Conflict',
      409,
      'The request repeats one the API has already acted on.',
      'Conflict',
    ),
    unsupportedMediaType: errorResponse(
      'UnsupportedMediaType',
      415,
      "The request body isn't JSON, as its Content-Type header doesn't say so.",
      'Unsupported Media Type',
    ),
    unprocessableContent: {
      id: 'UnprocessableContent',
      description: dedent`
        The request's parameters, headers or body are invalid. A validation
        error sets out the problems in \`details\`.
      `,
      content: {
        'application/json': {
          schema: z.union([
            getSchema('HttpValidationError', apiVersion),
            error,
          ]),
        },
      },
    },
    locked: errorResponse(
      'Locked',
      423,
      'The conversation is already processing a message.',
      'Locked',
    ),
    tooManyRequests: errorResponse(
      'TooManyRequests',
      429,
      dedent`
        The end user, or every client together, has sent too many requests. A
        client should retry the request with exponential backoff.
      `,
      'Too Many Requests',
    ),
    internalServerError: errorResponse(
      'InternalServerError',
      500,
      'Something went wrong in the API.',
      'Internal Server Error',
    ),
  } satisfies Record<string, ZodOpenApiResponseObject>;
}
