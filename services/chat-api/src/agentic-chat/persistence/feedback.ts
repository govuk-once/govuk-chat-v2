import {
  chatRegularRetention,
  epochSeconds,
} from '../../persistence/chat-table.ts';
import { cancellationCodes } from '../../persistence/thread-store.ts';
import { conversationStore } from './conversation-store.ts';

export type Reaction = 'positive' | 'negative';

export interface MessageKey {
  conversationId: string;
  messageId: string;
}

export interface StoredFeedback {
  reaction: Reaction;
  createdAt: string;
}

export type FeedbackOutcome =
  | { status: 'recorded'; feedback: StoredFeedback }
  | { status: 'conversation-not-found' }
  | { status: 'message-not-found' }
  | { status: 'already-given' };

// Records a reaction to an assistant message in the end user's
// conversation. Another end user's conversation is reported as not found,
// so a client can't tell it from one that doesn't exist. A reaction is kept
// for a year after it's given, so it can outlive its message.
export async function recordFeedback(
  endUserId: string,
  { conversationId, messageId }: MessageKey,
  reaction: Reaction,
): Promise<FeedbackOutcome> {
  const now = new Date();
  const nowSeconds = epochSeconds(now);
  const feedback = { reaction, createdAt: now.toISOString() };

  // Each comparison fails when its record is absent, so they need no exists
  // check alongside them.
  const result = await conversationStore.transaction
    .write(({ conversation, message, feedback: feedbackEntity }) => [
      conversation
        .check({ conversationId })
        .where(
          (attribute, operation) =>
            `${operation.eq(attribute.endUserId, endUserId)} AND ${operation.gt(attribute.expiresAt, nowSeconds)}`,
        )
        .commit(),
      message
        .check({ conversationId, messageId })
        .where(
          (attribute, operation) =>
            `${operation.eq(attribute.messageType, 'assistant')} AND ${operation.gt(attribute.expiresAt, nowSeconds)}`,
        )
        .commit(),
      feedbackEntity
        .create({
          conversationId,
          messageId,
          ...feedback,
          expiresAt: chatRegularRetention(now),
        })
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { status: 'recorded', feedback };
  }

  const codes = cancellationCodes(result.data);
  const [conversationCode, messageCode, feedbackCode] = codes;

  if (conversationCode === 'ConditionalCheckFailed') {
    return { status: 'conversation-not-found' };
  }
  if (messageCode === 'ConditionalCheckFailed') {
    return { status: 'message-not-found' };
  }
  if (
    feedbackCode === 'ConditionalCheckFailed' ||
    codes.includes('TransactionConflict')
  ) {
    return { status: 'already-given' };
  }
  throw new Error(`Feedback recording was cancelled: ${codes.join(', ')}`);
}

// The feedback given on each of the messages that have some, by message id.
export async function readFeedback(
  conversationId: string,
  messageIds: readonly string[],
): Promise<Map<string, StoredFeedback>> {
  if (messageIds.length === 0) {
    return new Map();
  }

  const { data, unprocessed } = await conversationStore.entities.feedback
    .get(messageIds.map((messageId) => ({ conversationId, messageId })))
    .go({ consistent: true });
  if (unprocessed.length > 0) {
    throw new Error(
      `Feedback read left ${unprocessed.length} keys unprocessed`,
    );
  }

  return new Map(
    data.map(({ messageId, reaction, createdAt }) => [
      messageId,
      { reaction, createdAt },
    ]),
  );
}
