import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';
import { BaseRelativeUrl } from './urls.ts';

export const CreateConversationRequest = registerSchema(
  'CreateConversationRequest',
  z.strictObject({}),
);

export const Conversation = registerSchema(
  'Conversation',
  z
    .strictObject({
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
    .meta({ description: "An end user's conversation with the chat agent." }),
);
