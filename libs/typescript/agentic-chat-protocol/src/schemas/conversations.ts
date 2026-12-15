import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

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
      firstMessageAt: z.iso.datetime().nullable().meta({
        description:
          "The `receivedAt` of the conversation's first message, or `null` before it has one.",
      }),
      lastMessageAt: z.iso.datetime().nullable().meta({
        description:
          "The `receivedAt` of the conversation's latest message, or `null` before it has one.",
      }),
      // z.url() only accepts absolute URLs, so a root relative one is checked
      // as a path: a single leading slash, not // which would name a host.
      messagesUrl: z
        .string()
        .regex(/^\/(?!\/)/)
        .meta({
          description:
            "The root relative URL to the conversation's latest messages.",
        }),
    })
    .meta({ description: "An end user's conversation with the chat agent." }),
);
