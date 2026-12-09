import { z } from 'zod';
import { CursorSchema } from './message-cursor.ts';
import { TurnCursorSchema } from './turn-cursor.ts';

// We may want to use JSON schema validaiton or use an OpenAPI spec
// for request and response validation. These are quite easy to convert to
// and can be used as a reference if we decide to use another approach.

export const MessageSchema = z
  .object({
    id: z.uuid({ message: 'id must be a valid UUID' }),
    role: z.enum(['user', 'assistant', 'system', 'tool']),
    content: z.string().min(1, 'content must not be empty'),
  })
  .strict();

export type Message = z.infer<typeof MessageSchema>;

export const RunAgentInputSchema = z
  .object({
    threadId: z.uuid({ message: 'threadId must be a valid UUID' }),
    runId: z.uuid({ message: 'runId must be a valid UUID' }),
    parentRunId: z.never().optional(),
    state: z.object({}).strict().optional(),
    forwardedProps: z.object({}).strict().optional(),
    messages: z
      .array(MessageSchema)
      .min(1, 'messages must contain at least one message')
      .refine((messages) => messages.at(-1)?.role === 'user', {
        message: 'the last message must be a user message',
      }),
    // Accepted so AG-UI clients that send them aren't rejected, but never
    // forwarded to the agent: see the invoke handler.
    tools: z.array(z.unknown()).optional(),
    context: z.array(z.unknown()).optional(),
  })
  .strict();

export const ClientInputHeadersSchema = z.object({
  'end-user-id': z.uuid({
    message: 'end-user-id must be a valid UUID',
  }),
});

export type RunAgentInputBody = z.infer<typeof RunAgentInputSchema>;
export type ClientInputHeaders = z.infer<typeof ClientInputHeadersSchema>;

export const ThreadMessagesPathParametersSchema = z.object({
  threadId: z.uuid({ message: 'threadId must be a valid UUID' }),
});

export type ThreadMessagesPathParameters = z.infer<
  typeof ThreadMessagesPathParametersSchema
>;

export const ThreadMessagesQuerySchema = z.object({
  cursor: CursorSchema.optional(),
});

export type ThreadMessagesQuery = z.infer<typeof ThreadMessagesQuerySchema>;

export const ThreadTurnsPathParametersSchema = z.object({
  threadId: z.uuid({ message: 'threadId must be a valid UUID' }),
});

export type ThreadTurnsPathParameters = z.infer<
  typeof ThreadTurnsPathParametersSchema
>;

export const ThreadTurnsQuerySchema = z.object({
  cursor: TurnCursorSchema.optional(),
});

export type ThreadTurnsQuery = z.infer<typeof ThreadTurnsQuerySchema>;

export const MessageFeedbackPathParametersSchema =
  ThreadMessagesPathParametersSchema.extend({
    messageId: z.uuid({ message: 'messageId must be a valid UUID' }),
  });

export type MessageFeedbackPathParameters = z.infer<
  typeof MessageFeedbackPathParametersSchema
>;

export const MessageFeedbackBodySchema = z
  .object({
    reaction: z.enum(['positive', 'negative']),
  })
  .strict();

export type MessageFeedbackBody = z.infer<typeof MessageFeedbackBodySchema>;

export const TurnFeedbackPathParametersSchema =
  ThreadTurnsPathParametersSchema.extend({
    // Turn ids are stored in lower case, so feedback given with an upper-case
    // id would never match its turn on a page.
    turnId: z.uuid({ message: 'turnId must be a valid UUID' }).toLowerCase(),
  });

export type TurnFeedbackPathParameters = z.infer<
  typeof TurnFeedbackPathParametersSchema
>;

export const TurnFeedbackBodySchema = z
  .object({
    reaction: z.enum(['positive', 'negative']),
  })
  .strict();

export type TurnFeedbackBody = z.infer<typeof TurnFeedbackBodySchema>;
