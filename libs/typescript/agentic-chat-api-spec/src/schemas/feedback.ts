import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';
import { exampleFeedbackCreatedAt } from './examples.ts';

export const Reaction = registerSchema(
  'Reaction',
  z.enum(['positive', 'negative']).meta({
    description: 'How the end user rated the assistant message.',
  }),
);

export const CreateFeedbackRequest = registerSchema(
  'CreateFeedbackRequest',
  z.strictObject({ reaction: Reaction }),
);

export const Feedback = registerSchema(
  'Feedback',
  z
    .object({
      type: z.literal('feedback'),
      reaction: Reaction,
      createdAt: z.iso.datetime().meta({
        description: 'When the API received the feedback.',
        examples: [exampleFeedbackCreatedAt],
      }),
    })
    .meta({
      description: "The end user's reaction to an assistant message.",
    }),
);
