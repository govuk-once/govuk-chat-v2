import dedent from 'dedent';
import { z } from 'zod';

import { BaseRelativeUrl } from './urls.ts';

export const CreateConversationRequest = z
  .strictObject({})
  .meta({ id: 'CreateConversationRequest' });

export const Conversation = z
  .object({
    id: z.uuid(),
    type: z.literal('conversation'),
    firstMessageAt: z.iso
      .datetime()
      .optional()
      .meta({
        description: dedent`
          The \`addedAt\` of the conversation's first message, absent
          before it has one.
        `,
      }),
    lastMessageAt: z.iso
      .datetime()
      .optional()
      .meta({
        description: dedent`
          The \`addedAt\` of the conversation's latest message, absent
          before it has one.
        `,
      }),
    messagesUrl: BaseRelativeUrl.meta({
      description:
        "The base relative URL to the conversation's latest messages.",
    }),
  })
  .meta({
    id: 'Conversation',
    description: "An end user's conversation with the chat agent.",
  });
