import { z } from 'zod';
import type { ZodOpenApiResponseObject } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { getSchema } from '../versions/index.ts';

// Built once per document, as zod-openapi registers a response with an id
// by the object, so another object with the same id is a duplicate.
export function errorResponses(apiVersion: ApiVersion) {
  const error = getSchema('HttpError', apiVersion);
  const errorResponse = (
    id: string,
    description: string,
  ): ZodOpenApiResponseObject => ({
    id,
    description,
    content: { 'application/json': { schema: error } },
  });

  return {
    unauthorized: errorResponse('Unauthorized', 'Unauthorized'),
    notFound: errorResponse('NotFound', 'Not Found'),
    conflict: errorResponse('Conflict', 'Conflict'),
    unsupportedMediaType: errorResponse(
      'UnsupportedMediaType',
      'Unsupported Media Type',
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
    tooManyRequests: errorResponse('TooManyRequests', 'Too Many Requests'),
    internalServerError: errorResponse(
      'InternalServerError',
      'Internal Server Error',
    ),
  } satisfies Record<string, ZodOpenApiResponseObject>;
}
