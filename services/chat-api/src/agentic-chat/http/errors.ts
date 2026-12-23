import type { SchemaInfer } from '@govuk-chat-v2/agentic-chat-api-spec';
import { z } from 'zod';
import type { ErrorResponses, JsonErrorResponse } from '../../http/errors.ts';

// The API always gives an error its status, though the spec allows an error
// from before a request reaches it to have none.
type ErrorBody = (
  SchemaInfer<'HttpError'> | SchemaInfer<'HttpValidationError'>
) & {
  status: number;
};

function jsonErrorResponse(body: ErrorBody): JsonErrorResponse {
  return {
    statusCode: body.status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const errorResponses: ErrorResponses = {
  general: (status, message) =>
    jsonErrorResponse({ type: 'error', status, errorType: 'general', message }),
  validation: (error) =>
    jsonErrorResponse({
      type: 'error',
      status: 422,
      errorType: 'validation',
      message: 'Unprocessable Content',
      details: z.flattenError(error),
    }),
};
