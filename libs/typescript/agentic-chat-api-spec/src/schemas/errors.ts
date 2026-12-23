import dedent from 'dedent';
import { z } from 'zod';

import { JsonPointer } from './json-pointer.ts';

// Has no id: each kind of error extends it with its own errorType.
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

export const HttpError = HttpErrorBase.extend({
  errorType: z.literal('general').meta({
    description: 'An error with nothing more to it than its message.',
  }),
}).meta({
  id: 'HttpError',
  description: 'The JSON body of an HTTP error response.',
  examples: [
    {
      type: 'error',
      status: 404,
      errorType: 'general',
      message: 'Conversation not found',
    },
  ],
});

export const ValidationProblem = z
  .object({
    in: z.enum(['path', 'query', 'header', 'body']).meta({
      description: 'The part of the request the problem is in.',
    }),
    name: z.string().optional().meta({
      description: 'The parameter or header the problem is in, if it is one.',
    }),
    pointer: JsonPointer.shape.pointer.optional().meta({
      description: dedent`
        Where in the body the problem is, as an
        [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901) JSON Pointer.
      `,
    }),
    message: z.string().meta({
      description: 'What the problem is, for developers.',
    }),
  })
  .meta({
    id: 'ValidationProblem',
    description: 'A problem with the input, and where it is.',
  });

export const HttpValidationError = HttpErrorBase.extend({
  errorType: z.literal('validation').meta({
    description: 'Invalid input, with the problems set out in `details`.',
  }),
  details: z.array(ValidationProblem).min(1).meta({
    description: 'Each problem with the input.',
  }),
}).meta({
  id: 'HttpValidationError',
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
      details: [
        {
          in: 'body',
          pointer: '/content',
          message: 'Too big: expected string to have <=2000 characters',
        },
      ],
    },
  ],
});
