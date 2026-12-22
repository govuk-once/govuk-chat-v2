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
    description: string,
    status: number,
    message = description,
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
    unauthorized: errorResponse('Unauthorized', 'Unauthorized', 401),
    notFound: errorResponse(
      'NotFound',
      'Not Found',
      404,
      'Conversation not found',
    ),
    conflict: errorResponse('Conflict', 'Conflict', 409),
    locked: errorResponse('Locked', 'Locked', 423),
    unsupportedMediaType: errorResponse(
      'UnsupportedMediaType',
      'Unsupported Media Type',
      415,
    ),
    unprocessableContent: {
      id: 'UnprocessableContent',
      description: 'Unprocessable Content',
      content: {
        'application/json': {
          schema: z.union([
            getSchema('HttpValidationError', apiVersion),
            error,
          ]),
        },
      },
    },
    tooManyRequests: errorResponse('TooManyRequests', 'Too Many Requests', 429),
    internalServerError: errorResponse(
      'InternalServerError',
      'Internal Server Error',
      500,
    ),
  } satisfies Record<string, ZodOpenApiResponseObject>;
}
