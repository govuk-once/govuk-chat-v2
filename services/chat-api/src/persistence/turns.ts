import { absentOrExpired, type threadStore } from './thread-store.ts';
import {
  AssistantTurnMessagesSchema,
  UserTurnMessagesSchema,
  type AssistantTurnMessages,
  type UserTurnMessages,
} from '../schemas/turn-messages.ts';

export interface RunTurns {
  userTurnMessages: UserTurnMessages;
  turnStartedAt: string;
  assistantTurnMessages: AssistantTurnMessages;
  firstOutputAt: string;
}

export interface TurnIds {
  userTurnId: string;
  assistantTurnId: string;
}

type TransactionEntities = Parameters<
  Parameters<typeof threadStore.transaction.write>[0]
>[0];

// For use inside a threadStore.transaction.write callback, passing the entities
// it's given. ElectroDB only types commit() on those, not on threadStore.entities.
export function userTurnCommits(
  {
    userTurn,
    messagePointer,
  }: Pick<TransactionEntities, 'userTurn' | 'messagePointer'>,
  {
    systemThreadId,
    runId,
    turnId,
    messages,
    createdAt,
    now,
    expiresAt,
  }: {
    systemThreadId: string;
    runId: string;
    turnId: string;
    messages: UserTurnMessages;
    createdAt: string;
    now: Date;
    expiresAt: number;
  },
) {
  const userMessages = UserTurnMessagesSchema.parse(messages);

  return [
    userTurn
      .put({
        systemThreadId,
        turnId,
        sender: 'user',
        runId,
        messages: userMessages,
        createdAt,
        expiresAt,
      })
      .commit(),
    messagePointer
      .put({
        systemThreadId,
        messageId: userMessages[0].id,
        turnId,
        expiresAt,
      })
      .where(absentOrExpired(now))
      .commit(),
  ];
}

// For use inside a threadStore.transaction.write callback, as userTurnCommits is.
export function assistantTurnCommits(
  {
    assistantTurn,
    messagePointer,
  }: Pick<TransactionEntities, 'assistantTurn' | 'messagePointer'>,
  {
    systemThreadId,
    runId,
    turnId,
    messages,
    firstOutputAt,
    now,
    expiresAt,
  }: {
    systemThreadId: string;
    runId: string;
    turnId: string;
    messages: AssistantTurnMessages;
    firstOutputAt: string;
    now: Date;
    expiresAt: number;
  },
) {
  const assistantMessages = AssistantTurnMessagesSchema.parse(messages);

  return [
    assistantTurn
      .put({
        systemThreadId,
        turnId,
        sender: 'assistant',
        runId,
        messages: assistantMessages,
        createdAt: now.toISOString(),
        firstOutputAt,
        expiresAt,
      })
      .commit(),
    ...assistantMessages.map((message) =>
      messagePointer
        .put({ systemThreadId, messageId: message.id, turnId, expiresAt })
        .where(absentOrExpired(now))
        .commit(),
    ),
  ];
}

export {
  getTurnPage,
  type StoredTurn,
  type TurnPage,
} from './turns/turn-page.ts';
