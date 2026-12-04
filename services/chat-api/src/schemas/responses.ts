import { z } from 'zod';
import {
  AssistantTurnMessagesSchema,
  UserTurnMessagesSchema,
} from './turn-messages.ts';

// These describe every JSON body the API sends. Handlers parse their bodies
// with them before responding, and the OpenAPI document is generated from
// them, so the two can't disagree.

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
    error: z.string().meta({ example: 'Messages retrieval error' }),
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

const pageUrl = (collection: string, direction: 'before' | 'after') =>
  z
    .string()
    .optional()
    .meta({
      description: `The relative path to the page ${direction} this one, if there is one.`,
      example:
        '/v1/threads/{threadId}/' + collection + '?cursor=eyJkaXJlY3Rpb24iOi',
    });

export const FeedbackSchema = z
  .strictObject({
    reaction: z.enum(['positive', 'negative']),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Feedback' });

const messageFields = {
  id: z.string(),
  content: z.string(),
  createdAt: z.iso.datetime(),
};

const UserMessageSchema = z
  .strictObject({ ...messageFields, role: z.literal('user') })
  .meta({ id: 'UserMessage' });

const AssistantMessageWithFeedbackSchema = z
  .strictObject({
    ...messageFields,
    role: z.literal('assistant'),
    feedback: FeedbackSchema,
  })
  .meta({
    id: 'AssistantMessageWithFeedback',
    description: 'An assistant message the end user has reacted to.',
  });

const AssistantMessageAwaitingFeedbackSchema = z
  .strictObject({
    ...messageFields,
    role: z.literal('assistant'),
    feedbackUrl: z.string().meta({
      description: 'The relative path to give feedback on this message.',
    }),
  })
  .meta({
    id: 'AssistantMessageAwaitingFeedback',
    description: 'An assistant message the end user has not reacted to yet.',
  });

const ResponseMessageSchema = z.union([
  UserMessageSchema,
  AssistantMessageWithFeedbackSchema,
  AssistantMessageAwaitingFeedbackSchema,
]);

export type ResponseMessage = z.input<typeof ResponseMessageSchema>;

export const MessagesPageSchema = z
  .strictObject({
    messages: z.array(ResponseMessageSchema),
    earlierMessagesUrl: pageUrl('messages', 'before'),
    laterMessagesUrl: pageUrl('messages', 'after'),
  })
  .meta({
    id: 'MessagesPage',
    description: "Up to 100 of a thread's messages, oldest first.",
  });

const turnFields = { id: z.uuid(), createdAt: z.iso.datetime() };

const UserTurnSchema = z
  .strictObject({
    ...turnFields,
    sender: z.literal('user'),
    messages: UserTurnMessagesSchema,
  })
  .meta({ id: 'UserTurn' });

const AssistantTurnSchema = z
  .strictObject({
    ...turnFields,
    sender: z.literal('assistant'),
    messages: AssistantTurnMessagesSchema,
  })
  .meta({ id: 'AssistantTurn' });

export const TurnsPageSchema = z
  .strictObject({
    turns: z.array(
      z.discriminatedUnion('sender', [UserTurnSchema, AssistantTurnSchema]),
    ),
    earlierTurnsUrl: pageUrl('turns', 'before'),
    laterTurnsUrl: pageUrl('turns', 'after'),
  })
  .meta({
    id: 'TurnsPage',
    description: "Up to 100 of a thread's turns, oldest first.",
  });

export const FeedbackRecordedSchema = z.strictObject({}).meta({
  id: 'FeedbackRecorded',
  description: 'An empty object.',
});
