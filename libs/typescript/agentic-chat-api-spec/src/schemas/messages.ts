import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';
import { Block, TextBlock } from './blocks.ts';
import { Feedback } from './feedback.ts';
import { BaseRelativeUrl } from './urls.ts';

export const UserMessage = registerSchema(
  'UserMessage',
  z.strictObject({
    id: z.uuid(),
    type: z.literal('message'),
    messageType: z.literal('user'),
    addedAt: z.iso.datetime().meta({
      description: 'When the message reached the API',
    }),
    // A union of one, leaving room for blocks from new kinds of input, such
    // as responses to components or uploads.
    blocks: z.array(z.discriminatedUnion('type', [TextBlock])).min(1),
  }),
);

export const AssistantMessage = registerSchema(
  'AssistantMessage',
  z.strictObject({
    id: z.uuid(),
    type: z.literal('message'),
    messageType: z.literal('assistant'),
    addedAt: z.iso.datetime().meta({
      description: 'When the agent started the message',
    }),
    blocks: z.array(Block),
    feedback: Feedback.optional(),
    feedbackUrl: BaseRelativeUrl.optional().meta({
      description: dedent`
        The base relative URL to give feedback on the message, absent once it
        has feedback
      `,
    }),
  }),
);

export const Message = registerSchema(
  'Message',
  z.discriminatedUnion('messageType', [UserMessage, AssistantMessage]),
);

export const MessagesPage = registerSchema(
  'MessagesPage',
  z
    .strictObject({
      type: z.literal('messagesPage'),
      messages: z.array(Message).max(100),
      earlierMessagesUrl: BaseRelativeUrl.optional().meta({
        description: dedent`
          The base relative URL to the page before this one, absent at the start
          of the conversation
        `,
      }),
      laterMessagesUrl: BaseRelativeUrl.optional().meta({
        description: dedent`
          The base relative URL to the page after this one, absent at the latest
          message
        `,
      }),
    })
    .meta({
      description: "Up to 100 of a conversation's messages, oldest first",
    }),
);
