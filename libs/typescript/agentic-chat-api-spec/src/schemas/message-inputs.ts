import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// Not registered: each input extends it with its own type.
const MessageInputBase = z.strictObject({
  idempotencyKey: z
    .uuid()
    .optional()
    .meta({
      description: dedent`
        A key the client generates, so that if it sends the request again,
        such as after a lost connection, the API only acts on it once
      `,
    }),
});

export const TextInput = registerSchema(
  'TextInput',
  MessageInputBase.extend({
    type: z.literal('textInput'),
    // An arbitrary limit, to stop infinitely large messages.
    content: z.string().min(1).max(2000),
    format: z.literal('plain').default('plain'),
  }).meta({ description: 'User providing free text input' }),
);

export const CreateMessageRequest = registerSchema(
  'CreateMessageRequest',
  // A union of one, leaving room for other kinds of input from the end user,
  // such as responses to components or other media input
  z.discriminatedUnion('type', [TextInput]),
);
