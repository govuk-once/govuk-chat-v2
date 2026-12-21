import dedent from 'dedent';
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

const UpdateEventBase = z.object({
  type: z.literal(eventType(UPDATE_EVENT)),
  updateType: z.string(),
});

// Updates share a type, so the API reference docs tell them apart by
// updateType too.
const updateEventTitle = (updateType: string) =>
  `${eventType(UPDATE_EVENT)}: ${updateType}`;

const exampleMessageId = '9a7c3e21-5b4d-4f6a-8c1e-2d3f4a5b6c7d';

export const UserMessageUpdateEvent = registerEventSchema(
  USER_MESSAGE_UPDATE_EVENT,
  UpdateEventBase.extend({
    updateType: z.literal('userMessage'),
    messageId: z.uuid(),
    addedAt: UserMessage.shape.addedAt.optional(),
  }).meta({
    title: updateEventTitle('userMessage'),
    description: dedent`
      What the server knows about the user message, such as its id, so the
      client can keep its copy in step.
    `,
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
      description: dedent`
        The base relative URL to give feedback on the message, sent once the
        message is complete and stored.
      `,
    }),
  }).meta({
    title: updateEventTitle('assistantMessage'),
    description: dedent`
      What the server knows about the assistant message, such as its id, so
      the client can keep its copy in step.
    `,
    examples: [
      {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: exampleMessageId,
        addedAt: '2026-12-14T10:15:32Z',
        feedbackUrl: `/agentic-chat/v1/conversations/5e2d1c0b-3a4f-4e6d-9b8c-7a6f5e4d3c2b/messages/${exampleMessageId}/feedback`,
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
      description: 'Whose message triggered the guardrail.',
    }),
    clearAssistantMessage: z.boolean().optional().meta({
      description: 'Whether to clear the assistant message streamed so far.',
    }),
  }).meta({
    title: updateEventTitle('guardrailTriggered'),
    description:
      "A guardrail was triggered by the end user's or the assistant's message.",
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
