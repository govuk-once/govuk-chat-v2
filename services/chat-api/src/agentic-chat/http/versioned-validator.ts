import type { MiddlewareObj, Request } from '@middy/core';
import type { ApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import type { z } from 'zod';
import { validateAgainstSchema } from '../../http/zod-validator.ts';
import type { ApiVersionEvent } from './api-version.ts';
import { errorResponses } from './errors.ts';

// Like the chat API's validators, but with the schema for the version the
// request asked for, so it goes after apiVersionResolver.

// Named as OpenAPI names where a parameter is, with the API Gateway event
// field each is in.
const EVENT_FIELDS = {
  body: 'body',
  path: 'pathParameters',
  query: 'queryStringParameters',
} as const;

type ValidatedPart = keyof typeof EVENT_FIELDS;
type EventField<Part extends ValidatedPart> = (typeof EVENT_FIELDS)[Part];

export type ValidatedEvent<Part extends ValidatedPart, T> = Omit<
  APIGatewayProxyEvent,
  EventField<Part>
> &
  Record<EventField<Part>, T>;

type SchemaForVersion<T extends z.ZodType> = (apiVersion: ApiVersion) => T;

export function versionedValidator<
  Part extends ValidatedPart,
  T extends z.ZodType,
>(
  part: Part,
  schemaFor: SchemaForVersion<T>,
): MiddlewareObj<ApiVersionEvent & ValidatedEvent<Part, z.infer<T>>> {
  const field: EventField<Part> = EVENT_FIELDS[part];
  return {
    before: (
      request: Request<ApiVersionEvent & ValidatedEvent<Part, z.infer<T>>>,
    ) => {
      const result = validateAgainstSchema(
        request.event[field] ?? {},
        schemaFor(request.event.apiVersion),
        part,
        errorResponses,
      );
      if ('response' in result) return result.response;

      const validated: Record<EventField<Part>, z.infer<T>> = request.event;
      validated[field] = result.data;
    },
  };
}
