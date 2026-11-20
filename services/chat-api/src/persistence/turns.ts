import {
  AssistantTurnMessagesSchema,
  UserTurnMessagesSchema,
  type AssistantTurnMessages,
  type UserTurnMessages,
} from '../schemas/turn-messages.ts';
import { absentOrExpired, type service } from './service.ts';

export interface TurnInput {
  userTurn: { createdAt: string; messages: UserTurnMessages };
  assistantTurn: { firstOutputAt: string; messages: AssistantTurnMessages };
}

type TransactionEntities = Parameters<
  Parameters<typeof service.transaction.write>[0]
>[0];
type TurnEntities = Pick<
  TransactionEntities,
  'userTurn' | 'assistantTurn' | 'messagePointer'
>;

export function turnWrites(
  { userTurn, assistantTurn, messagePointer }: TurnEntities,
  { systemThreadId, runId }: { systemThreadId: string; runId: string },
  turns: TurnInput,
  now: Date,
  expiresAt: number,
) {
  const userMessages = UserTurnMessagesSchema.parse(turns.userTurn.messages);
  const assistantMessages = AssistantTurnMessagesSchema.parse(
    turns.assistantTurn.messages,
  );
  const userTurnId = crypto.randomUUID();

  return [
    userTurn
      .put({
        systemThreadId,
        turnId: userTurnId,
        sender: 'user',
        runId,
        messages: userMessages,
        createdAt: turns.userTurn.createdAt,
        expiresAt,
      })
      .commit(),
    assistantTurn
      .put({
        systemThreadId,
        turnId: crypto.randomUUID(),
        sender: 'assistant',
        runId,
        messages: assistantMessages,
        createdAt: now.toISOString(),
        firstOutputAt: turns.assistantTurn.firstOutputAt,
        expiresAt,
      })
      .commit(),
    messagePointer
      .put({
        systemThreadId,
        messageId: userMessages[0].id,
        turnId: userTurnId,
        expiresAt,
      })
      .where(absentOrExpired(now))
      .commit(),
  ];
}
