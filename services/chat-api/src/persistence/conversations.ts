import { conversationStore } from './conversation-store.ts';
import { chatRegularRetention } from './thread-store.ts';

export interface NewConversation {
  endUserId: string;
  firstMessageAt?: string;
}

export interface StoredConversation {
  conversationId: string;
  firstMessageAt?: string;
  lastMessageAt?: string;
}

export async function createConversation(
  conversation: NewConversation,
): Promise<StoredConversation> {
  const now = new Date();
  const timestamp = now.toISOString();

  const { data } = await conversationStore.entities.conversation
    .create({
      ...conversation,
      conversationId: crypto.randomUUID(),
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: chatRegularRetention(now),
    })
    .go();

  return data;
}
