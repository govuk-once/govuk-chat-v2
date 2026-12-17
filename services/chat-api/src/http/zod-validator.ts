import type { MiddlewareObj, Request } from '@middy/core';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { z } from 'zod';
import {
  chatApiErrorResponses,
  type ErrorResponses,
  type JsonErrorResponse,
} from './errors.ts';
import { logger } from '../logging/logger.ts';

export type ValidatedBodyEvent<T> = Omit<APIGatewayProxyEvent, 'body'> & {
  body: T;
};

export type ValidatedHeadersEvent<T> = Omit<APIGatewayProxyEvent, 'headers'> & {
  headers: T;
};

export function validateAgainstSchema<S extends z.ZodType>(
  value: unknown,
  schema: S,
  target: string,
  errors: ErrorResponses,
): { data: z.infer<S> } | { response: JsonErrorResponse } {
  const result = schema.safeParse(value);
  if (!result.success) {
    logger.warn('Request failed schema validation', {
      error: result.error,
      target,
    });
    return { response: errors.validation(z.flattenError(result.error)) };
  }

  return { data: result.data };
}

export function zodBodyValidator<T extends z.ZodType>(
  schema: T,
  errors: ErrorResponses = chatApiErrorResponses,
): MiddlewareObj<ValidatedBodyEvent<z.infer<T>>> {
  return {
    before: (request: Request<ValidatedBodyEvent<z.infer<T>>>) => {
      const result = validateAgainstSchema(
        request.event.body ?? {},
        schema,
        'body',
        errors,
      );
      if ('response' in result) return result.response;

      request.event.body = result.data;
    },
  };
}

export function zodHeadersValidator<
  T extends z.ZodType<Record<string, string | undefined>>,
>(
  schema: T,
  errors: ErrorResponses = chatApiErrorResponses,
): MiddlewareObj<ValidatedHeadersEvent<z.infer<T>>> {
  return {
    before: (request: Request<ValidatedHeadersEvent<z.infer<T>>>) => {
      const result = validateAgainstSchema(
        request.event.headers ?? {},
        schema,
        'headers',
        errors,
      );
      if ('response' in result) return result.response;

      request.event.headers = { ...request.event.headers, ...result.data };
    },
  };
}

export type ValidatedPathParametersEvent<T> = Omit<
  APIGatewayProxyEvent,
  'pathParameters'
> & {
  pathParameters: T;
};

export function zodPathParametersValidator<T extends z.ZodType>(
  schema: T,
  errors: ErrorResponses = chatApiErrorResponses,
): MiddlewareObj<ValidatedPathParametersEvent<z.infer<T>>> {
  return {
    before: (request: Request<ValidatedPathParametersEvent<z.infer<T>>>) => {
      const result = validateAgainstSchema(
        request.event.pathParameters ?? {},
        schema,
        'pathParameters',
        errors,
      );
      if ('response' in result) return result.response;

      request.event.pathParameters = result.data;
    },
  };
}

export type ValidatedQueryEvent<T> = Omit<
  APIGatewayProxyEvent,
  'queryStringParameters'
> & {
  queryStringParameters: T;
};

export function zodQueryValidator<T extends z.ZodType>(
  schema: T,
  errors: ErrorResponses = chatApiErrorResponses,
): MiddlewareObj<ValidatedQueryEvent<z.infer<T>>> {
  return {
    before: (request: Request<ValidatedQueryEvent<z.infer<T>>>) => {
      const result = validateAgainstSchema(
        request.event.queryStringParameters ?? {},
        schema,
        'queryStringParameters',
        errors,
      );
      if ('response' in result) return result.response;

      request.event.queryStringParameters = result.data;
    },
  };
}
