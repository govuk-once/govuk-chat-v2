import { z } from 'zod';

import { exampleFeedbackCreatedAt } from './examples.ts';

export const Reaction = z.enum(['positive', 'negative']).meta({
    id: 'Reaction',
    description: 'How the end user rated the assistant message.',
  });

export const CreateFeedbackRequest = z
  .strictObject({ reaction: Reaction })
  .meta({ id: 'CreateFeedbackRequest' });

export const Feedback = z
    .object({
      type: z.literal('feedback'),
      reaction: Reaction,
      createdAt: z.iso.datetime().meta({
        description: 'When the API received the feedback.',
        examples: [exampleFeedbackCreatedAt],
      }),
    })
    .meta({
      id: 'Feedback',
      description: "The end user's reaction to an assistant message.",
    });
