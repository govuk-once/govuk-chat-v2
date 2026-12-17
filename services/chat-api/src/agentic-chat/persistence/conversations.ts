import { epochSeconds } from '../../persistence/chat-table.ts';
import { conversationStore } from './conversation-store.ts';

// A conversation does nothing until it has a message, so one that's never
// given one is kept for a day rather than the year a chat record is.
// TODO: extend to chatRegularRetention when a message is added, once the
// messages endpoint exists.
const EMPTY_CONVERSATION_RETENTION_IN_SECONDS = 86_400;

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
