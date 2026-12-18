import type { StoredBlock } from './conversation-store.ts';
import { conversationStore } from './conversation-store.ts';
import { readFeedback, type StoredFeedback } from './feedback.ts';
import { MessageCursor } from './message-cursor.ts';

export const MESSAGE_PAGE_SIZE = 100;

interface MessagePosition {
  messageId: string;
  addedAt: string;
}

export type ListedMessage = MessagePosition & { blocks: StoredBlock[] } & (
    | { messageType: 'user' }
    | { messageType: 'assistant'; feedback?: StoredFeedback }
  );

export interface MessagePage {
  messages: ListedMessage[];
  earlier?: MessageCursor;
  later?: MessageCursor;
}

type Order = 'asc' | 'desc';

// Only messages are in a conversation's partition of the index, so lt reads
// no other entity's items, and gt, matching the key exactly, leaves out the
// cursor's own message.
function queryFrom(conversationId: string, from?: MessageCursor) {
  const query = conversationStore.entities.message.query.byAddedAt({
    conversationId,
  });
  if (!from) {
    return query;
  }
  const position = { addedAt: from.addedAt, messageId: from.messageId };
  return from.direction === 'before' ? query.lt(position) : query.gt(position);
}

// Reads one more message than a page, to know if there are more beyond it.
async function queryMessages(
  conversationId: string,
  from: MessageCursor | undefined,
  order: Order,
): Promise<ListedMessage[]> {
  const { data } = await queryFrom(conversationId, from).go({
    order,
    limit: MESSAGE_PAGE_SIZE + 1,
    count: MESSAGE_PAGE_SIZE + 1,
  });
  return data.map(({ messageId, addedAt, messageType, blocks }) => ({
    messageId,
    addedAt,
    messageType,
    blocks,
  }));
}

// Takes the messages in the order they were read, nearest the cursor first,
// so the slice keeps the messages next to it. A backward page is then put
// back oldest first.
function toMessagePage(
  messagesInReadOrder: ListedMessage[],
  from: MessageCursor | undefined,
): MessagePage {
  const isAscending = from?.direction === 'after';
  const hasMoreInPagedDirection =
    messagesInReadOrder.length > MESSAGE_PAGE_SIZE;
  const page = messagesInReadOrder.slice(0, MESSAGE_PAGE_SIZE);
  const messages = isAscending ? page : page.toReversed();

  const oldest = messages.at(0);
  const newest = messages.at(-1);
  if (!oldest || !newest) {
    return { messages };
  }

  // A page reached from a cursor always has the cursor's message on the side
  // it came from, so only the paged direction needs the extra read.
  const hasEarlier = isAscending || hasMoreInPagedDirection;
  const hasLater =
    from !== undefined && (!isAscending || hasMoreInPagedDirection);

  return {
    messages,
    ...(hasEarlier && { earlier: MessageCursor.before(oldest) }),
    ...(hasLater && { later: MessageCursor.after(newest) }),
  };
}

async function withFeedback(
  conversationId: string,
  messages: ListedMessage[],
): Promise<ListedMessage[]> {
  const feedbackByMessageId = await readFeedback(
    conversationId,
    messages
      .filter(({ messageType }) => messageType === 'assistant')
      .map(({ messageId }) => messageId),
  );
  return messages.map((message) => {
    const feedback = feedbackByMessageId.get(message.messageId);
    return feedback ? { ...message, feedback } : message;
  });
}

/**
A page of a conversation's messages, oldest first: the latest without a
cursor, or those before or after the cursor's message.
*/
export async function getMessagePage(
  conversationId: string,
  from?: MessageCursor,
): Promise<MessagePage> {
  const order = from?.direction === 'after' ? 'asc' : 'desc';
  const messages = await queryMessages(conversationId, from, order);
  const page = toMessagePage(messages, from);

  return {
    ...page,
    messages: await withFeedback(conversationId, page.messages),
  };
}
