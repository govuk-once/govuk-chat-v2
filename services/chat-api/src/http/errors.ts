import type { MiddlewareObj, Request } from '@middy/core';
import { z } from 'zod';
import { logger } from '../logging/logger.ts';

// What z.flattenError gives, with messages as strings. ReturnType would take
// its last overload, whose messages are unknown.
export type FlattenedError = z.core.$ZodFlattenedError<unknown>;

export interface SimpleErrorBody {
  error: string;
}

export interface ValidationErrorBody {
  error: string;
  details: FlattenedError;
}

export type ErrorBody = SimpleErrorBody | ValidationErrorBody;

export interface JsonErrorResponse {
  statusCode: number;
  headers: { 'Content-Type': 'application/json' };
  body: string;
}

export function buildJsonErrorResponse(
  statusCode: number,
  body: ErrorBody,
): JsonErrorResponse {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

// The part of a request that's validated, by OpenAPI's names for where a
// parameter is.
export type RequestPart = 'path' | 'query' | 'header' | 'body';

// How an API shapes its error bodies, so the chat API and the agentic chat
// API, whose bodies differ, can share the middleware that rejects requests.
export interface ErrorResponses {
  general: (statusCode: number, message: string) => JsonErrorResponse;
  validation: (error: z.ZodError, part: RequestPart) => JsonErrorResponse;
}

export const chatApiErrorResponses: ErrorResponses = {
  general: (statusCode, message) =>
    buildJsonErrorResponse(statusCode, { error: message }),
  validation: (error) =>
    buildJsonErrorResponse(422, {
      error: 'Unprocessable Content',
      details: z.flattenError(error),
    }),
};

interface HttpErrorLike {
  statusCode?: number;
  message?: string;
  expose?: boolean;
}

export function jsonHttpErrorHandler(
  errors: ErrorResponses = chatApiErrorResponses,
): MiddlewareObj<unknown> {
  return {
    onError: (request: Request<unknown>) => {
      // Something earlier in the chain already produced a response, so the
      // error has been handled and shouldn't be overwritten.
      if (request.response !== undefined) return;

      const error = (request.error ?? {}) as HttpErrorLike;
      const statusCode = error.statusCode ?? 500;
      const isExposable = error.expose ?? statusCode < 500;

      const logContext = { error: request.error, statusCode };
      if (statusCode < 500) {
        logger.warn('Request rejected before reaching the handler', logContext);
      } else {
        logger.error('Request failed with an unhandled error', logContext);
      }

      // Returning the response would stop middy running the onError hooks
      // registered before this one, such as the logger's key reset.
      request.response = errors.general(
        statusCode,
        isExposable && error.message ? error.message : 'Internal Server Error',
      );
    },
  };
}
