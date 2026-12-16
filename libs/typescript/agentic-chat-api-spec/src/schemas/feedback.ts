import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

export const Reaction = registerSchema(
  'Reaction',
  z.enum(['positive', 'negative']),
);

export const CreateFeedbackRequest = registerSchema(
  'CreateFeedbackRequest',
  z.strictObject({ reaction: Reaction }),
);

export const Feedback = registerSchema(
  'Feedback',
  z
    .strictObject({
      type: z.literal('feedback'),
      reaction: Reaction,
      createdAt: z.iso.datetime(),
    })
    .meta({ description: 'Feedback a user applied to an assistant message' }),
);
