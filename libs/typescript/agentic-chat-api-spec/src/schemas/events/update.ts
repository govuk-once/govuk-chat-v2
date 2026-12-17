import { z } from 'zod';

import { registerEventSchema } from '../../schema-register.ts';
import {
  ASSISTANT_MESSAGE_UPDATE_EVENT,
  GUARDRAIL_TRIGGERED_UPDATE_EVENT,
  UPDATE_EVENT,
  USER_MESSAGE_UPDATE_EVENT,
  eventType,
} from './index.ts';
import { AssistantMessage, UserMessage } from '../messages.ts';
import { BaseRelativeUrl } from '../urls.ts';

const UpdateEventBase = z.looseObject({
  type: z.literal(eventType(UPDATE_EVENT)),
  updateType: z.string(),
});

const exampleMessageId = '9a7c3e21-5b4d-4f6a-8c1e-2d3f4a5b6c7d';

export const UserMessageUpdateEvent = registerEventSchema(
  USER_MESSAGE_UPDATE_EVENT,
  UpdateEventBase.extend({
    updateType: z.literal('userMessage'),
    messageId: z.uuid(),
    addedAt: UserMessage.shape.addedAt.optional(),
  }).meta({
    description: "What's known about the user message",
    examples: [
      {
        type: 'updateEvent',
        updateType: 'userMessage',
        messageId: exampleMessageId,
        addedAt: '2026-12-14T10:15:30Z',
      },
    ],
  }),
  { emittedBy: ['api'] },
);

export const AssistantMessageUpdateEvent = registerEventSchema(
  ASSISTANT_MESSAGE_UPDATE_EVENT,
  UpdateEventBase.extend({
    updateType: z.literal('assistantMessage'),
    messageId: z.uuid(),
    addedAt: AssistantMessage.shape.addedAt.optional(),
    feedbackUrl: BaseRelativeUrl.optional().meta({
      description: 'The base relative URL to give feedback on the message',
    }),
  }).meta({
    description: "What's known about the assistant message",
    examples: [
      {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: exampleMessageId,
        addedAt: '2026-12-14T10:15:32Z',
        feedbackUrl: `/agentic-chat/conversations/5e2d1c0b-3a4f-4e6d-9b8c-7a6f5e4d3c2b/messages/${exampleMessageId}/feedback`,
      },
    ],
  }),
  { emittedBy: ['api'] },
);

export const GuardrailTriggeredUpdateEvent = registerEventSchema(
  GUARDRAIL_TRIGGERED_UPDATE_EVENT,
  UpdateEventBase.extend({
    updateType: z.literal('guardrailTriggered'),
    source: z.enum(['userMessage', 'assistantMessage']).meta({
      description: 'The message the guardrail blocked',
    }),
    clearAssistantMessage: z.boolean().optional().meta({
      description: 'Whether to clear the assistant message streamed so far',
    }),
  }).meta({
    description: 'A guardrail blocked a message',
    examples: [
      {
        type: 'updateEvent',
        updateType: 'guardrailTriggered',
        source: 'assistantMessage',
        clearAssistantMessage: true,
      },
    ],
  }),
);
