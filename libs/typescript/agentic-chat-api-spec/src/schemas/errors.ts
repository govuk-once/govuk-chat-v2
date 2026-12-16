import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// Not registered: each kind of error extends it with its own errorType.
const ErrorBase = z.strictObject({
  type: z.literal('error'),
  status: z.int().min(400).max(599).meta({
    description: "The response's HTTP status code",
  }),
  message: z.string(),
});

export const ApiError = registerSchema(
  'Error',
  ErrorBase.extend({
    errorType: z.literal('general'),
  }).meta({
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
export const ValidationError = registerSchema(
  'ValidationError',
  ErrorBase.extend({
    errorType: z.literal('validation'),
    // Zod's flattened error shape, as z.flattenError gives it.
    details: z.strictObject({
      formErrors: z.array(z.string()).meta({
        description: 'Problems with the input as a whole',
      }),
      fieldErrors: z.record(z.string(), z.array(z.string())).meta({
        description: 'Problems with each field, by its name',
      }),
    }),
  }).meta({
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
