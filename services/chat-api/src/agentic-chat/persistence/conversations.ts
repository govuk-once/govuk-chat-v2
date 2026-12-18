import { epochSeconds } from '../../persistence/chat-table.ts';
import { conversationStore } from './conversation-store.ts';

// A conversation does nothing until it has a message, so one that's never
// given one is kept for a day rather than the year a chat record is. Adding
// a message keeps it for a year, as finishInvoke does.
const EMPTY_CONVERSATION_RETENTION_IN_SECONDS = 86_400;

export interface StoredConversation {
  conversationId: string;
  firstMessageAt?: string;
  lastMessageAt?: string;
}

export async function createConversation(endUserId: string): Promise<string> {
  const now = new Date();
  const timestamp = now.toISOString();
  const { data } = await conversationStore.entities.conversation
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
export async function findConversation(
  endUserId: string,
  conversationId: string,
): Promise<StoredConversation | undefined> {
  const { data } = await conversationStore.entities.conversation
    .get({ conversationId })
    .go({ consistent: true });

  if (
    !data ||
    data.endUserId !== endUserId ||
    data.expiresAt <= epochSeconds(new Date())
  ) {
    return undefined;
  }
  const { conversationId: id, firstMessageAt, lastMessageAt } = data;
  return { conversationId: id, firstMessageAt, lastMessageAt };
}
