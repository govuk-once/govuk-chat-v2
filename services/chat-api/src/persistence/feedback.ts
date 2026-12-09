import type { WhereAttributeSymbol } from 'electrodb';
import {
  cancellationCodes,
  chatRegularRetention,
  epochSeconds,
  threadStore,
} from './thread-store.ts';

export interface FeedbackKey {
  systemThreadId: string;
  messageId: string;
}

export type Reaction = 'positive' | 'negative';

export interface MessageFeedback {
  reaction: Reaction;
  createdAt: string;
}

export type FeedbackOutcome =
  | { status: 'recorded' }
  | { status: 'message-not-found' }
  | { status: 'already-provided' };

interface FeedbackTargetRecord {
  role: WhereAttributeSymbol<string>;
  expiresAt: WhereAttributeSymbol<number>;
}

interface FeedbackTargetOperations {
  eq: (attribute: WhereAttributeSymbol<string>, value: string) => string;
  gt: (attribute: WhereAttributeSymbol<number>, value: number) => string;
}

// Both comparisons fail when the message is absent, so no exists check is
// needed alongside them.
function unexpiredAssistantMessage(now: Date) {
  return (
    attribute: FeedbackTargetRecord,
    operation: FeedbackTargetOperations,
  ): string =>
    `${operation.gt(attribute.expiresAt, epochSeconds(now))} AND ${operation.eq(attribute.role, 'assistant')}`;
}

// TODO: remove recordFeedback and readFeedback, which recordTurnFeedback and
// readTurnFeedback copy, when the messages endpoint is removed.
export async function recordFeedback(
  key: FeedbackKey,
  reaction: Reaction,
): Promise<FeedbackOutcome> {
  const now = new Date();
  const { systemThreadId, messageId } = key;

  const result = await threadStore.transaction
    .write(({ message, feedback }) => [
      message
        .check({ systemThreadId, messageId })
        .where(unexpiredAssistantMessage(now))
        .commit(),
      feedback
        .create({
          systemThreadId,
          messageId,
          reaction,
          createdAt: now.toISOString(),
          expiresAt: chatRegularRetention(now),
        })
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { status: 'recorded' };
  }

  const codes = cancellationCodes(result.data);
  const [messageCode, feedbackCode] = codes;

  if (messageCode === 'ConditionalCheckFailed') {
    return { status: 'message-not-found' };
  }
  if (
    feedbackCode === 'ConditionalCheckFailed' ||
    codes.includes('TransactionConflict')
  ) {
    return { status: 'already-provided' };
  }
  throw new Error(`Feedback recording was cancelled: ${codes.join(', ')}`);
}

export async function readFeedback(
  systemThreadId: string,
  messageIds: readonly string[],
): Promise<Map<string, MessageFeedback>> {
  if (messageIds.length === 0) {
    return new Map();
  }

  const { data, unprocessed } = await threadStore.entities.feedback
    .get(messageIds.map((messageId) => ({ systemThreadId, messageId })))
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

export interface TurnFeedbackKey {
  systemThreadId: string;
  turnId: string;
}

export interface TurnFeedback {
  reaction: Reaction;
  createdAt: string;
}

export type TurnFeedbackOutcome =
  | { status: 'recorded' }
  | { status: 'turn-not-found' }
  | { status: 'already-provided' };

export async function recordTurnFeedback(
  key: TurnFeedbackKey,
  reaction: Reaction,
): Promise<TurnFeedbackOutcome> {
  const now = new Date();
  const { systemThreadId, turnId } = key;

  const result = await threadStore.transaction
    .write(({ assistantTurn, turnFeedback }) => [
      // The comparison fails when the turn is absent, so it needs no exists
      // check alongside it.
      assistantTurn
        .check({ systemThreadId, turnId })
        .where((attribute, operation) =>
          operation.gt(attribute.expiresAt, epochSeconds(now)),
        )
        .commit(),
      turnFeedback
        .create({
          systemThreadId,
          turnId,
          reaction,
          createdAt: now.toISOString(),
          expiresAt: chatRegularRetention(now),
        })
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { status: 'recorded' };
  }

  const codes = cancellationCodes(result.data);
  const [turnCode, feedbackCode] = codes;

  if (turnCode === 'ConditionalCheckFailed') {
    return { status: 'turn-not-found' };
  }
  if (
    feedbackCode === 'ConditionalCheckFailed' ||
    codes.includes('TransactionConflict')
  ) {
    return { status: 'already-provided' };
  }
  throw new Error(`Feedback recording was cancelled: ${codes.join(', ')}`);
}

export async function readTurnFeedback(
  systemThreadId: string,
  turnIds: readonly string[],
): Promise<Map<string, TurnFeedback>> {
  if (turnIds.length === 0) {
    return new Map();
  }

  const { data, unprocessed } = await threadStore.entities.turnFeedback
    .get(turnIds.map((turnId) => ({ systemThreadId, turnId })))
    .go({ consistent: true });
  if (unprocessed.length > 0) {
    throw new Error(
      `Feedback read left ${unprocessed.length} keys unprocessed`,
    );
  }

  return new Map(
    data.map(({ turnId, reaction, createdAt }) => [
      turnId,
      { reaction, createdAt },
    ]),
  );
}
