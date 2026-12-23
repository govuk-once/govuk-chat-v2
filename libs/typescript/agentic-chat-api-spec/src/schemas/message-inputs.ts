import dedent from 'dedent';
import { z } from 'zod';

// Has no id: each input extends it with its own type.
const MessageInputBase = z.strictObject({
  idempotencyKey: z
    .uuid()
    .optional()
    .meta({
      description: dedent`
        A key the client generates, so that if it sends the request again,
        such as after a lost connection, the API only acts on it once.
      `,
    }),
});

export const TextInput = MessageInputBase.extend({
    type: z.literal('textInput'),
    // An arbitrary limit, to stop infinitely large messages.
    content: z
      .string()
      .min(1)
      .max(2000)
      .meta({ description: 'What the end user typed.' }),
    format: z.literal('plain').default('plain').meta({
      description: 'How the content is formatted. Only plain text for now.',
    }),
  }).meta({ id: 'TextInput', description: 'Free text the end user typed.' });

export const CreateMessageRequest = z
  .discriminatedUnion('type', [TextInput])
  .meta({
    id: 'CreateMessageRequest',
    description: dedent`
      What the end user sends as a message. Only text for now. Later versions
      may add other kinds of input, such as answers to a component, uploads,
      or a combination.
    `,
  });
