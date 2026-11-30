import type { WhereAttributeSymbol } from 'electrodb';
import {
  absentOrExpired,
  cancellationCodes,
  chatRegularRetention,
  epochSeconds,
  threadStore,
} from './thread-store.ts';
import {
  assistantTurnCommit,
  userTurnCommits,
  type RunTurns,
  type TurnIds,
} from './turns.ts';

const leaseSeconds = Number(process.env.RUN_LOCK_LEASE_SECONDS);
if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds <= 0) {
  throw new Error('RUN_LOCK_LEASE_SECONDS is not configured');
}

export interface RunKey {
  systemThreadId: string;
  runId: string;
  messageId: string;
}

export interface MessageInput {
  messageId: string;
  role: string;
  content: string;
  createdAt: string;
}

export type RunClaim =
  | { status: 'claimed' }
  | { status: 'thread-busy' }
  | { status: 'duplicate-run' }
  | { status: 'duplicate-message' };

interface ClaimedRecord {
  runId: WhereAttributeSymbol<string>;
}

interface ClaimOperations {
  notExists: (attribute: WhereAttributeSymbol<string>) => string;
  eq: (attribute: WhereAttributeSymbol<string>, value: string) => string;
}

function claimedBy(runId: string) {
  return (attribute: ClaimedRecord, operation: ClaimOperations): string =>
    `(${operation.notExists(attribute.runId)} OR ${operation.eq(attribute.runId, runId)})`;
}

export async function beginRun(key: RunKey): Promise<RunClaim> {
  const now = new Date();
  const nowSeconds = epochSeconds(now);
  const { systemThreadId, runId, messageId } = key;

  const result = await threadStore.transaction
    .write(({ runLock, run, messagePointer }) => [
      runLock
        .put({
          systemThreadId,
          runId,
          expiresAt: nowSeconds + leaseSeconds,
        })
        .where(
          (attribute, operation) =>
            `(${operation.notExists(attribute.runId)} OR ${operation.lte(attribute.expiresAt, nowSeconds)})`,
        )
        .commit(),
      run.check({ systemThreadId, runId }).where(absentOrExpired(now)).commit(),
      messagePointer
        .check({ systemThreadId, messageId })
        .where(absentOrExpired(now))
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { status: 'claimed' };
  }

  const codes = cancellationCodes(result.data);
  const [lockCode, runCode, messageCode] = codes;

  if (
    lockCode === 'ConditionalCheckFailed' ||
    codes.includes('TransactionConflict')
  ) {
    return { status: 'thread-busy' };
  }
  if (runCode === 'ConditionalCheckFailed') {
    return { status: 'duplicate-run' };
  }
  if (messageCode === 'ConditionalCheckFailed') {
    return { status: 'duplicate-message' };
  }
  throw new Error(`Run claim was cancelled: ${codes.join(', ')}`);
}

export async function finishRun(
  key: RunKey,
  messages: MessageInput[],
  turns: RunTurns,
): Promise<TurnIds> {
  const now = new Date();
  const expiresAt = chatRegularRetention(now);
  const { systemThreadId, runId } = key;
  const turnIds = {
    userTurnId: crypto.randomUUID(),
    assistantTurnId: crypto.randomUUID(),
  };

  const result = await threadStore.transaction
    .write(({ runLock, run, message, ...turnEntities }) => [
      run
        .put({
          systemThreadId,
          runId,
          createdAt: now.toISOString(),
          expiresAt,
        })
        .where(absentOrExpired(now))
        .commit(),
      ...messages.map((input) =>
        message
          .put({
            systemThreadId,
            messageId: input.messageId,
            role: input.role,
            content: input.content,
            runId,
            createdAt: input.createdAt,
            expiresAt,
          })
          .where(absentOrExpired(now))
          .commit(),
      ),
      ...userTurnCommits(turnEntities, {
        systemThreadId,
        runId,
        turnId: turnIds.userTurnId,
        messages: turns.userTurnMessages,
        createdAt: turns.turnStartedAt,
        now,
        expiresAt,
      }),
      assistantTurnCommit(turnEntities, {
        systemThreadId,
        runId,
        turnId: turnIds.assistantTurnId,
        messages: turns.assistantTurnMessages,
        firstOutputAt: turns.firstOutputAt,
        createdAt: now.toISOString(),
        expiresAt,
      }),
      runLock.delete({ systemThreadId }).where(claimedBy(runId)).commit(),
    ])
    .go();

  if (!result.canceled) {
    return turnIds;
  }

  const codes = cancellationCodes(result.data);
  throw new Error(`Run completion was cancelled: ${codes.join(', ')}`);
}

export async function releaseRun(
  key: Pick<RunKey, 'systemThreadId' | 'runId'>,
): Promise<void> {
  await threadStore.entities.runLock
    .delete({ systemThreadId: key.systemThreadId })
    .where(claimedBy(key.runId))
    .go();
}
