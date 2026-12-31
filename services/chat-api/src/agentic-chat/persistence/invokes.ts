import type { WhereAttributeSymbol } from 'electrodb';
import {
  chatRegularRetention,
  epochSeconds,
} from '../../persistence/chat-table.ts';
import { cancellationCodes } from '../../persistence/thread-store.ts';
import { agenticChatStore, type MessageBlock } from './agentic-chat-store.ts';

const leaseSeconds = Number(process.env.INVOKE_LOCK_LEASE_SECONDS);
if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds <= 0) {
  throw new Error('INVOKE_LOCK_LEASE_SECONDS is not configured');
}

// Names an invocation by its conversation and the user message it's for.
export interface InvokeKey {
  conversationId: string;
  userMessageId: string;
}

export type InvokeClaim =
  | { status: 'claimed' }
  | { status: 'conversation-not-found' }
  | { status: 'conversation-busy' }
  | { status: 'message-already-added' };

export interface StoredMessage {
  messageId: string;
  addedAt: string;
  blocks: MessageBlock[];
}

export interface MessageExchange {
  userMessage: StoredMessage;
  assistantMessage: StoredMessage;
}

interface LockRecord {
  userMessageId: WhereAttributeSymbol<string>;
}

interface LockOperations {
  notExists: (attribute: WhereAttributeSymbol<string>) => string;
  eq: (attribute: WhereAttributeSymbol<string>, value: string) => string;
}

function lockedBy(userMessageId: string) {
  return (attribute: LockRecord, operation: LockOperations): string =>
    `(${operation.notExists(attribute.userMessageId)} OR ${operation.eq(attribute.userMessageId, userMessageId)})`;
}

// Claims the conversation for an invocation, if it's the end user's, not
// already invoking the agent, and doesn't already have the user message.
// Another end user's conversation is reported as not found, so a client
// can't tell it from one that doesn't exist. The user message is only
// stored when an invocation succeeds, so a retried request is refused once
// its message is stored, but can invoke again if the first attempt failed.
export async function beginInvoke(
  endUserId: string,
  { conversationId, userMessageId }: InvokeKey,
): Promise<InvokeClaim> {
  const nowSeconds = epochSeconds(new Date());

  const result = await agenticChatStore.transaction
    .write(({ conversation, invokeLock, userMessage }) => [
      // The comparison fails when the conversation is absent, so it needs no
      // exists check alongside it.
      conversation
        .check({ conversationId })
        .where(
          (attribute, operation) =>
            `${operation.eq(attribute.endUserId, endUserId)} AND ${operation.gt(attribute.expiresAt, nowSeconds)}`,
        )
        .commit(),
      invokeLock
        .put({
          conversationId,
          userMessageId,
          expiresAt: nowSeconds + leaseSeconds,
        })
        .where(
          (attribute, operation) =>
            `(${operation.notExists(attribute.userMessageId)} OR ${operation.lte(attribute.expiresAt, nowSeconds)})`,
        )
        .commit(),
      userMessage
        .check({ conversationId, messageId: userMessageId })
        .where((attribute, operation) =>
          operation.notExists(attribute.messageId),
        )
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { status: 'claimed' };
  }

  const codes = cancellationCodes(result.data);
  const [conversationCode, lockCode, userMessageCode] = codes;

  if (conversationCode === 'ConditionalCheckFailed') {
    return { status: 'conversation-not-found' };
  }
  if (userMessageCode === 'ConditionalCheckFailed') {
    return { status: 'message-already-added' };
  }
  if (
    lockCode === 'ConditionalCheckFailed' ||
    codes.includes('TransactionConflict')
  ) {
    return { status: 'conversation-busy' };
  }
  throw new Error(`Invoke claim was cancelled: ${codes.join(', ')}`);
}

// Stores an invocation's messages and releases its claim, together, so a
// conversation is never left with a user message and no assistant message.
// Storing a message keeps the conversation for as long as a chat record, as
// it's no longer empty.
export async function finishInvoke(
  key: InvokeKey,
  exchange: MessageExchange,
): Promise<void> {
  const now = new Date();
  const expiresAt = chatRegularRetention(now);
  const { conversationId } = key;

  const result = await agenticChatStore.transaction
    .write(({ conversation, invokeLock, userMessage, assistantMessage }) => [
      userMessage
        .create({
          conversationId,
          messageType: 'user',
          ...exchange.userMessage,
          expiresAt,
        })
        .commit(),
      assistantMessage
        .create({
          conversationId,
          messageType: 'assistant',
          ...exchange.assistantMessage,
          expiresAt,
        })
        .commit(),
      conversation
        .update({ conversationId })
        .data((attribute, operation) => {
          operation.set(attribute.updatedAt, now.toISOString());
          operation.set(
            attribute.lastMessageAt,
            exchange.assistantMessage.addedAt,
          );
          operation.set(attribute.expiresAt, expiresAt);
          operation.ifNotExists(
            attribute.firstMessageAt,
            exchange.userMessage.addedAt,
          );
        })
        .where((attribute, operation) =>
          operation.exists(attribute.conversationId),
        )
        .commit(),
      invokeLock
        .delete({ conversationId })
        .where(lockedBy(key.userMessageId))
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return;
  }

  const codes = cancellationCodes(result.data);
  throw new Error(`Invoke completion was cancelled: ${codes.join(', ')}`);
}

export async function releaseInvoke(key: InvokeKey): Promise<void> {
  await agenticChatStore.entities.invokeLock
    .delete({ conversationId: key.conversationId })
    .where(lockedBy(key.userMessageId))
    .go();
}
