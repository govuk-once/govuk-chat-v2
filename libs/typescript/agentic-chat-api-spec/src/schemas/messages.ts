import dedent from 'dedent';
import { z } from 'zod';

import { buildUrl } from '../api-urls.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { registerSchema } from '../schema-register.ts';
import { Block, TextBlock } from './blocks.ts';
import { Feedback } from './feedback.ts';
import {
  exampleAssistantMessageAddedAt,
  exampleConversationId,
  exampleAssistantMessageId,
  exampleUserMessageId,
  exampleUserMessageAddedAt,
  exampleEarlierMessagesCursor,
  exampleLaterMessagesCursor,
} from './examples.ts';
import { BaseRelativeUrl } from './urls.ts';

const exampleMessagesUrl = buildUrl('listMessages', {
  apiVersion: DEFAULT_API_VERSION,
  conversationId: exampleConversationId,
});

export const UserMessage = registerSchema(
  'UserMessage',
  z
    .object({
      id: z.uuid().meta({ examples: [exampleUserMessageId] }),
      type: z.literal('message'),
      messageType: z.literal('user'),
      addedAt: z.iso.datetime().meta({
        description: 'When the message reached the API.',
        examples: [exampleUserMessageAddedAt],
      }),
      blocks: z
        .array(
          z.discriminatedUnion('type', [TextBlock]).meta({
            description: dedent`
              Only text for now. Later versions may add blocks for other kinds
              of input, such as answers to a component or uploads.
            `,
          }),
        )
        .min(1),
    })
    .meta({
      description: 'A message the end user sent.',
    }),
);

export const AssistantMessage = registerSchema(
  'AssistantMessage',
  z
    .object({
      id: z.uuid().meta({ examples: [exampleAssistantMessageId] }),
      type: z.literal('message'),
      messageType: z.literal('assistant'),
      addedAt: z.iso.datetime().meta({
        description: 'When the agent started the message.',
        examples: [exampleAssistantMessageAddedAt],
      }),
      blocks: z.array(Block),
      feedback: Feedback.optional(),
      feedbackUrl: BaseRelativeUrl.optional().meta({
        description: dedent`
          The base relative URL to give feedback on the message, absent once it
          has feedback.
        `,
        examples: [
          buildUrl('createFeedback', {
            apiVersion: DEFAULT_API_VERSION,
            conversationId: exampleConversationId,
            messageId: exampleAssistantMessageId,
          }),
        ],
      }),
    })
    .meta({
      description: "A message from the assistant, GOV.UK Chat's AI agent.",
    }),
);

export const Message = registerSchema(
  'Message',
  z.discriminatedUnion('messageType', [UserMessage, AssistantMessage]).meta({
    description: dedent`
      A message in a conversation, told apart by who sent it in
      \`messageType\`. Later versions may add other senders, such as system
      messages or human assistants.
    `,
  }),
);

export const MessagesPage = registerSchema(
  'MessagesPage',
  z
    .object({
      type: z.literal('messagesPage'),
      messages: z.array(Message).max(100),
      earlierMessagesUrl: BaseRelativeUrl.optional().meta({
        description: dedent`
          The base relative URL to the page before this one, absent at the start
          of the conversation.
        `,
        examples: [
          `${exampleMessagesUrl}?cursor=${exampleEarlierMessagesCursor}`,
        ],
      }),
      laterMessagesUrl: BaseRelativeUrl.optional().meta({
        description: dedent`
          The base relative URL to the page after this one, absent at the latest
          message.
        `,
        examples: [
          `${exampleMessagesUrl}?cursor=${exampleLaterMessagesCursor}`,
        ],
      }),
    })
    .meta({
      description: "Up to 100 of a conversation's messages, oldest first.",
    }),
);
