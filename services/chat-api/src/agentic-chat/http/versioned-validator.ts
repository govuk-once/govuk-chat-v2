import type { MiddlewareObj, Request } from '@middy/core';
import type { ApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import type { z } from 'zod';
import { validateAgainstSchema } from '../../http/zod-validator.ts';
import type { ApiVersionEvent } from './api-version.ts';
import { errorResponses } from './errors.ts';

// Like the chat API's validators, but with the schema for the version the
// request asked for, so it goes after apiVersionResolver.

type ValidatedPart = 'body' | 'pathParameters' | 'queryStringParameters';

export type ValidatedEvent<Part extends ValidatedPart, T> = Omit<
  APIGatewayProxyEvent,
  Part
> &
  Record<Part, T>;

type SchemaForVersion<T extends z.ZodType> = (apiVersion: ApiVersion) => T;

export function versionedValidator<
  Part extends ValidatedPart,
  T extends z.ZodType,
>(
  part: Part,
  schemaFor: SchemaForVersion<T>,
): MiddlewareObj<ApiVersionEvent & ValidatedEvent<Part, z.infer<T>>> {
  return {
    before: (
      request: Request<ApiVersionEvent & ValidatedEvent<Part, z.infer<T>>>,
    ) => {
      const result = validateAgainstSchema(
        request.event[part] ?? {},
        schemaFor(request.event.apiVersion),
        part,
        errorResponses,
      );
      if ('response' in result) return result.response;

      const validated: Record<Part, z.infer<T>> = request.event;
      validated[part] = result.data;
    },
  };
}
