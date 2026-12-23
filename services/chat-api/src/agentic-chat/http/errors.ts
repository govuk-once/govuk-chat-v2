import type { SchemaInfer } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import type {
  ErrorResponses,
  JsonErrorResponse,
  RequestPart,
} from '../../http/errors.ts';

// The API always gives an error its status, though the spec allows an error
// from before a request reaches it to have none.
type ErrorBody = (
  SchemaInfer<'HttpError'> | SchemaInfer<'HttpValidationError'>
) & {
  status: number;
};

type ValidationProblem = SchemaInfer<'ValidationProblem'>;

function jsonErrorResponse(body: ErrorBody): JsonErrorResponse {
  return {
    statusCode: body.status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

// RFC 6901 escapes ~ and / in each reference token, ~ first so the ~ that
// escapes a / isn't escaped again.
function jsonPointer(path: PropertyKey[]): string {
  return path
    .map((key) => `/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`)
    .join('');
}

// Where each problem is: by a JSON Pointer in the body, or elsewhere by the
// name of the parameter or header, as those are flat.
function validationProblems(
  error: z.ZodError,
  part: RequestPart,
): ValidationProblem[] {
  return error.issues.map(({ path, message }) => {
    if (part === 'body') {
      return { in: part, pointer: jsonPointer(path), message };
    }
    const [name] = path;
    return name === undefined
      ? { in: part, message }
      : { in: part, name: String(name), message };
  });
}

export const errorResponses: ErrorResponses = {
  general: (status, message) =>
    jsonErrorResponse({ type: 'error', status, errorType: 'general', message }),
  validation: (error, part) =>
    jsonErrorResponse({
      type: 'error',
      status: 422,
      errorType: 'validation',
      message: 'Unprocessable Content',
      details: validationProblems(error, part),
    }),
};
