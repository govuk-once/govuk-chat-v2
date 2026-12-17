import { z } from 'zod';
import {
  AssistantTurnMessagesSchema,
  UserTurnMessagesSchema,
} from './turn-messages.ts';

// The JSON bodies the API sends. The OpenAPI spec is generated from these,
// and handlers type their bodies against them.

export const ErrorResponseSchema = z
  .strictObject({
    error: z.string().meta({ example: 'Thread not found' }),
  })
  .meta({ id: 'Error', description: 'A request the API could not fulfil.' });

const fieldMessages = z.array(z.string());

const FlattenedErrorSchema = z
  .strictObject({
    formErrors: fieldMessages,
    fieldErrors: z.partialRecord(z.string(), fieldMessages),
  })
  .meta({
    description:
      'The validation problems, as `formErrors` for the input as a whole ' +
      'and `fieldErrors` keyed by field name.',
    example: {
      formErrors: [],
      fieldErrors: { threadId: ['threadId must be a valid UUID'] },
    },
  });

export const ValidationErrorResponseSchema = z
  .strictObject({
    error: z.string().meta({ example: 'Unprocessable Content' }),
    details: FlattenedErrorSchema,
  })
  .meta({
    id: 'ValidationError',
    description: 'A header, parameter or body that failed validation.',
  });

export type ErrorResponse = z.input<typeof ErrorResponseSchema>;
export type ValidationErrorResponse = z.input<
  typeof ValidationErrorResponseSchema
>;

const FeedbackSchema = z
  .strictObject({
    reaction: z.enum(['positive', 'negative']),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Feedback', description: "The end user's reaction to a turn." });

const turnFields = { id: z.uuid(), createdAt: z.iso.datetime() };

const UserTurnSchema = z
  .strictObject({
    ...turnFields,
    sender: z.literal('user'),
    messages: UserTurnMessagesSchema,
  })
  .meta({ id: 'UserTurn', description: "The end user's message in a run." });

const assistantTurnFields = {
  ...turnFields,
  sender: z.literal('assistant'),
  messages: AssistantTurnMessagesSchema,
};

const AssistantTurnWithFeedbackSchema = z
  .strictObject({ ...assistantTurnFields, feedback: FeedbackSchema })
  .meta({
    id: 'AssistantTurnWithFeedback',
    description:
      "The agent's reply in a run, which the end user has reacted to. " +
      'Its assistant message is followed by any activities.',
  });

const AssistantTurnAwaitingFeedbackSchema = z
  .strictObject({
    ...assistantTurnFields,
    feedbackUrl: z.string().meta({
      description: 'The relative path to give feedback on this turn.',
      example:
        '/v1/threads/8f1e6f8a-9f6b-4c1e-9a43-1c5b0f3e2d7a/turns/' +
        '3d2c1b0a-5e4f-4a6b-8c7d-9e0f1a2b3c4d/feedback',
    }),
  })
  .meta({
    id: 'AssistantTurnAwaitingFeedback',
    description:
      "The agent's reply in a run, which the end user hasn't reacted to " +
      'yet. Its assistant message is followed by any activities.',
  });

const pageUrl = (direction: 'before' | 'after') =>
  z
    .string()
    .optional()
    .meta({
      description: `The relative path to the page ${direction} this one, if there is one.`,
    });

export const TurnsPageSchema = z
  .strictObject({
    turns: z.array(
      z.union([
        UserTurnSchema,
        AssistantTurnWithFeedbackSchema,
        AssistantTurnAwaitingFeedbackSchema,
      ]),
    ),
    earlierTurnsUrl: pageUrl('before'),
    laterTurnsUrl: pageUrl('after'),
  })
  .meta({
    id: 'TurnsPage',
    description:
      "Up to 100 of a thread's turns, oldest first, as a user turn and an " +
      'assistant turn for each run.',
  });

export type TurnsPage = z.input<typeof TurnsPageSchema>;
export type ResponseTurn = TurnsPage['turns'][number];

export const FeedbackRecordedSchema = z.strictObject({}).meta({
  id: 'FeedbackRecorded',
  description: 'An empty object.',
});

export type FeedbackRecorded = z.input<typeof FeedbackRecordedSchema>;
