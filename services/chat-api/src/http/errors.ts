import type { MiddlewareObj, Request } from '@middy/core';
import { logger } from '../logging/logger.ts';
import type {
  ErrorResponse,
  ValidationErrorResponse,
} from '../schemas/responses.ts';

// Typed rather than parsed, unlike success bodies: every error body is built
// here from a string or z.flattenError's output, so the type is enough.
export type ErrorBody = ErrorResponse | ValidationErrorResponse;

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

interface HttpErrorLike {
  statusCode?: number;
  message?: string;
  expose?: boolean;
}

export function jsonHttpErrorHandler(
  unexpectedErrorMessage: string,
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
      request.response = buildJsonErrorResponse(statusCode, {
        error:
          isExposable && error.message ? error.message : unexpectedErrorMessage,
      });
    },
  };
}
