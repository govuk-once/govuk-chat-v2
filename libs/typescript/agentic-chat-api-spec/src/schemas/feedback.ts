import { z } from 'zod';

export const Reaction = z
  .enum(['positive', 'negative'])
  .meta({ id: 'Reaction' });

export const CreateFeedbackRequest = z
  .strictObject({ reaction: Reaction })
  .meta({ id: 'CreateFeedbackRequest' });

export const Feedback = z
  .object({
    type: z.literal('feedback'),
    reaction: Reaction,
    createdAt: z.iso.datetime(),
  })
  .meta({
    id: 'Feedback',
    description: 'Feedback a user applied to an assistant message.',
  });
