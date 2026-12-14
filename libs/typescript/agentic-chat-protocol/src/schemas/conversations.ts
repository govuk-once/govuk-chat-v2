import { z } from 'zod';

import { registerSchema } from './register.ts';

export const CreateConversationRequest = registerSchema(
  'CreateConversationRequest',
  z.strictObject({}),
);

export const Conversation = registerSchema(
  'Conversation',
  z
    .strictObject({
      id: z.uuid().meta({ description: 'Assigned by the server.' }),
      type: z.literal('conversation'),
      firstMessageAt: z.iso.datetime().nullable().meta({
        description:
          "The `receivedAt` of the conversation's first message, or `null` before it has one.",
      }),
      lastMessageAt: z.iso.datetime().nullable().meta({
        description:
          "The `receivedAt` of the conversation's latest message, or `null` before it has one.",
      }),
      messagesUrl: z.string().meta({
        description: "The relative path to the conversation's latest messages.",
      }),
    })
    .meta({ description: "An end user's conversation with the chat agent." }),
);
