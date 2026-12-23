import dedent from 'dedent';
import { z } from 'zod';

import { buildUrl } from '../api-urls.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { registerSchema } from '../schema-register.ts';
import {
  exampleAssistantMessageAddedAt,
  exampleConversationId,
  exampleUserMessageAddedAt,
} from './examples.ts';
import { BaseRelativeUrl } from './urls.ts';

export const CreateConversationRequest = registerSchema(
  'CreateConversationRequest',
  z.strictObject({}),
);

export const Conversation = registerSchema(
  'Conversation',
  z
    .object({
      id: z.uuid().meta({ examples: [exampleConversationId] }),
      type: z.literal('conversation'),
      firstMessageAt: z.iso
        .datetime()
        .optional()
        .meta({
          description: dedent`
            The \`addedAt\` of the conversation's first message, absent
            before it has one.
          `,
          examples: [exampleUserMessageAddedAt],
        }),
      lastMessageAt: z.iso
        .datetime()
        .optional()
        .meta({
          description: dedent`
            The \`addedAt\` of the conversation's latest message, absent
            before it has one.
          `,
          examples: [exampleAssistantMessageAddedAt],
        }),
      messagesUrl: BaseRelativeUrl.meta({
        description:
          "The base relative URL to the conversation's latest messages.",
        examples: [
          buildUrl('listMessages', {
            apiVersion: DEFAULT_API_VERSION,
            conversationId: exampleConversationId,
          }),
        ],
      }),
    })
    .meta({ description: "An end user's conversation with the chat agent." }),
);
