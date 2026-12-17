import type {
  ErrorResponses,
  FlattenedError,
  JsonErrorResponse,
} from '../../http/errors.ts';

interface ErrorBodyBase {
  type: 'error';
  status: number;
  message: string;
}

interface GeneralErrorBody extends ErrorBodyBase {
  errorType: 'general';
}

interface ValidationErrorBody extends ErrorBodyBase {
  errorType: 'validation';
  details: FlattenedError;
}

function jsonErrorResponse(
  body: GeneralErrorBody | ValidationErrorBody,
): JsonErrorResponse {
  return {
    statusCode: body.status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const errorResponses: ErrorResponses = {
  general: (status, message) =>
    jsonErrorResponse({ type: 'error', status, errorType: 'general', message }),
  validation: (details) =>
    jsonErrorResponse({
      type: 'error',
      status: 422,
      errorType: 'validation',
      message: 'Unprocessable Content',
      details,
    }),
};
