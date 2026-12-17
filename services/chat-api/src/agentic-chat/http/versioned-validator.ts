import type { MiddlewareObj, Request } from '@middy/core';
import type { ApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import {
  validateAgainstSchema,
  type ValidatedBodyEvent,
} from '../../http/zod-validator.ts';
import type { ApiVersionEvent } from './api-version.ts';
import { errorResponses } from './errors.ts';

// Like the chat API's body validator, but with the schema for the version the
// request asked for, so it goes after apiVersionResolver.

type SchemaForVersion<T extends z.ZodType> = (apiVersion: ApiVersion) => T;

export function versionedBodyValidator<T extends z.ZodType>(
  schemaFor: SchemaForVersion<T>,
): MiddlewareObj<ApiVersionEvent & ValidatedBodyEvent<z.infer<T>>> {
  return {
    before: (
      request: Request<ApiVersionEvent & ValidatedBodyEvent<z.infer<T>>>,
    ) => {
      const result = validateAgainstSchema(
        request.event.body ?? {},
        schemaFor(request.event.apiVersion),
        'body',
        errorResponses,
      );
      if ('response' in result) return result.response;

      request.event.body = result.data;
    },
  };
}
