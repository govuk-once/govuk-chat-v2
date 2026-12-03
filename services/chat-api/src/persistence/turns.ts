import { absentOrExpired, type service } from './service.ts';
import type { GuardrailBlocked } from '../schemas/guardrail-blocked.ts';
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
  guardrailBlocked?: GuardrailBlocked;
}

type TransactionEntities = Parameters<
  Parameters<typeof service.transaction.write>[0]
>[0];

// For use inside a service.transaction.write callback, passing the entities
// it's given. ElectroDB only types commit() on those, not on service.entities.
export function userTurnCommits(
  {
    userTurn,
    messagePointer,
  }: Pick<TransactionEntities, 'userTurn' | 'messagePointer'>,
  {
    systemThreadId,
    runId,
    messages,
    createdAt,
    now,
    expiresAt,
  }: {
    systemThreadId: string;
    runId: string;
    messages: UserTurnMessages;
    createdAt: string;
    now: Date;
    expiresAt: number;
  },
) {
  const userMessages = UserTurnMessagesSchema.parse(messages);
  const turnId = crypto.randomUUID();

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

// For use inside a service.transaction.write callback, as userTurnCommits is.
export function assistantTurnCommit(
  { assistantTurn }: Pick<TransactionEntities, 'assistantTurn'>,
  {
    systemThreadId,
    runId,
    messages,
    firstOutputAt,
    guardrailBlocked,
    createdAt,
    expiresAt,
  }: {
    systemThreadId: string;
    runId: string;
    messages: AssistantTurnMessages;
    firstOutputAt: string;
    guardrailBlocked: GuardrailBlocked | undefined;
    createdAt: string;
    expiresAt: number;
  },
) {
  return assistantTurn
    .put({
      systemThreadId,
      turnId: crypto.randomUUID(),
      sender: 'assistant',
      runId,
      messages: AssistantTurnMessagesSchema.parse(messages),
      createdAt,
      firstOutputAt,
      guardrailBlocked,
      expiresAt,
    })
    .commit();
}

export {
  getTurnPage,
  type StoredTurn,
  type TurnPage,
} from './turns/turn-page.ts';
