import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// Not registered: each kind of error extends it with its own errorType.
const HttpErrorBase = z.object({
  type: z.literal('error'),
  status: z
    .int()
    .min(400)
    .max(599)
    .optional()
    .meta({
      description: dedent`
        The response's HTTP status code. It's absent from some errors sent
        before a request reaches the API, so a client should rely on the
        response's status code instead.
      `,
    }),
  message: z.string().meta({
    description: dedent`
      What went wrong, for developers. A client shouldn't show it to end users
      or parse it, and should act on the response's status code instead.
    `,
  }),
});

export const HttpError = registerSchema(
  'HttpError',
  HttpErrorBase.extend({
    errorType: z.literal('general').meta({
      description: 'An error with nothing more to it than its message.',
    }),
  }).meta({
    description: 'The JSON body of an HTTP error response.',
    examples: [
      {
        type: 'error',
        status: 404,
        errorType: 'general',
        message: 'Conversation not found',
      },
    ],
  }),
);

// TODO: at point of implementing this schema, consider decoupling error from
// Zod structure. Its errors are only keyed by top-level field, so an error in
// a nested field or array item loses the path that says where it is.
export const HttpValidationError = registerSchema(
  'HttpValidationError',
  HttpErrorBase.extend({
    errorType: z.literal('validation').meta({
      description: 'Invalid input, with the problems set out in `details`.',
    }),
    // Zod's flattened error shape, as z.flattenError gives it.
    details: z.object({
      formErrors: z.array(z.string()).meta({
        description: 'Problems with the input as a whole.',
      }),
      fieldErrors: z.record(z.string(), z.array(z.string())).meta({
        description: 'Problems with each field, by its name.',
      }),
    }),
  }).meta({
    description: dedent`
      The JSON body of an HTTP error response for invalid input, with the
      problems set out in \`details\`.
    `,
    examples: [
      {
        type: 'error',
        status: 422,
        errorType: 'validation',
        message: 'Unprocessable Content',
        details: {
          formErrors: [],
          fieldErrors: {
            content: ['Too big: expected string to have <=2000 characters'],
          },
        },
      },
    ],
  }),
);
