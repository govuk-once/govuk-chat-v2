import { z } from 'zod';
import type { AgenticChatVersion } from './versions.ts';

// Everything any version can show of a conversation. Each version's
// response picks its fields from it, so a handler builds one representation
// and parsing it with a version's schema strips what that version doesn't
// show.
const ConversationRepresentationSchema = z.object({
  id: z.uuid(),
  type: z.literal('conversation'),
  firstMessageAt: z.iso.datetime().nullable(),
  lastMessageAt: z.iso.datetime().nullable(),
  messagesUrl: z.string(),
});

export type ConversationRepresentation = z.infer<
  typeof ConversationRepresentationSchema
>;

const CONVERSATION_SCHEMAS = {
  '2026-12-01': {
    request: z.object({}).strict(),
    response: ConversationRepresentationSchema.pick({
      id: true,
      type: true,
      messagesUrl: true,
    }),
  },
  '2027-03-01': {
    request: z.object({ firstMessageAt: z.iso.datetime() }).strict(),
    response: ConversationRepresentationSchema.pick({
      id: true,
      type: true,
      firstMessageAt: true,
      lastMessageAt: true,
      messagesUrl: true,
    }),
  },
} as const satisfies Record<
  AgenticChatVersion,
  { request: z.ZodType; response: z.ZodType }
>;

export type ConversationSchemas = typeof CONVERSATION_SCHEMAS;

export function conversationSchemasFor<V extends AgenticChatVersion>(
  version: V,
): ConversationSchemas[V] {
  return CONVERSATION_SCHEMAS[version];
}
