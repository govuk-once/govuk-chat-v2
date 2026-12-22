import type { EntityItem } from 'electrodb';
import { epochSeconds } from '../../persistence/chat-table.ts';
import { agenticChatStore } from './agentic-chat-store.ts';

// A conversation does nothing until it has a message, so one that's never
// given one is kept for a day rather than the year a chat record is.
// TODO: extend to chatRegularRetention when a message is added, once the
// messages endpoint exists.
const EMPTY_CONVERSATION_RETENTION_IN_SECONDS = 86_400;

export type ConversationItem = EntityItem<
  typeof agenticChatStore.entities.conversation
>;

export async function createConversation(endUserId: string): Promise<string> {
  const now = new Date();
  const timestamp = now.toISOString();
  const { data } = await agenticChatStore.entities.conversation
    .create({
      conversationId: crypto.randomUUID(),
      endUserId,
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: epochSeconds(now) + EMPTY_CONVERSATION_RETENTION_IN_SECONDS,
    })
    .go();

  return data.conversationId;
}

// Another end user's conversation is treated as absent, so a client can't
// tell it from one that doesn't exist. So is an expired one, as DynamoDB
// can take a while to delete it.
export async function findEndUserConversation(
  endUserId: string,
  conversationId: string,
): Promise<ConversationItem | undefined> {
  const { data } = await agenticChatStore.entities.conversation
    .get({ conversationId })
    .go({ consistent: true });

  return !data ||
    data.endUserId !== endUserId ||
    data.expiresAt <= epochSeconds(new Date())
    ? undefined
    : data;
}
