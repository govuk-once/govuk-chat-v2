import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import type { recordFeedback } from './feedback.ts';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const A_YEAR_AHEAD = NOW_SECONDS + 31_536_000;

const END_USER_ID = crypto.randomUUID();
const KEY = {
  conversationId: crypto.randomUUID(),
  messageId: crypto.randomUUID(),
};

const testEnv = {} as { recordFeedback: typeof recordFeedback };

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const feedbackModule = await import('./feedback.ts');
  testEnv.recordFeedback = feedbackModule.recordFeedback;
});

afterAll(() => {
  vi.useRealTimers();
});

function transactionCancelled(codes: string[]): Error {
  return Object.assign(new Error('Transaction cancelled'), {
    CancellationReasons: codes.map((Code) => ({ Code })),
  });
}

interface WriteItem {
  Key?: Record<string, string>;
  Item?: Record<string, unknown>;
  ExpressionAttributeValues?: Record<string, unknown>;
}

interface TransactItem {
  Put?: WriteItem;
  ConditionCheck?: WriteItem;
}

function transactItems(): TransactItem[] {
  const input = send.mock.calls[0][0] as {
    input: { TransactItems?: TransactItem[] };
  };
  return input.input.TransactItems ?? expect.fail('Expected a transaction');
}

function conditionValues(item: WriteItem | undefined): unknown[] {
  return Object.values(item?.ExpressionAttributeValues ?? {});
}

describe('recordFeedback', () => {
  it("records a reaction to an assistant message in the end user's conversation", async () => {
    send.mockResolvedValueOnce({});

    await expect(
      testEnv.recordFeedback(END_USER_ID, KEY, 'positive'),
    ).resolves.toEqual({
      status: 'recorded',
      feedback: { reaction: 'positive', createdAt: NOW.toISOString() },
    });

    const [conversationCheck, messageCheck, feedback] = transactItems();
    expect(conditionValues(conversationCheck.ConditionCheck)).toEqual(
      expect.arrayContaining([END_USER_ID, NOW_SECONDS]),
    );
    expect(conditionValues(messageCheck.ConditionCheck)).toEqual(
      expect.arrayContaining(['assistant', NOW_SECONDS]),
    );
    expect(feedback.Put?.Item).toMatchObject({
      ...KEY,
      reaction: 'positive',
      expiresAt: A_YEAR_AHEAD,
    });
  });

  it.each([
    ['conversation-not-found', ['ConditionalCheckFailed', 'None', 'None']],
    [
      'conversation-not-found',
      ['ConditionalCheckFailed', 'ConditionalCheckFailed', 'None'],
    ],
    ['message-not-found', ['None', 'ConditionalCheckFailed', 'None']],
    ['already-given', ['None', 'None', 'ConditionalCheckFailed']],
    ['already-given', ['None', 'None', 'TransactionConflict']],
  ])(
    'reports %s when recording is cancelled with %j',
    async (status, codes) => {
      send.mockRejectedValueOnce(transactionCancelled(codes));

      await expect(
        testEnv.recordFeedback(END_USER_ID, KEY, 'negative'),
      ).resolves.toEqual({ status });
    },
  );

  it('throws when recording is cancelled for another reason', async () => {
    send.mockRejectedValueOnce(
      transactionCancelled(['None', 'None', 'ThrottlingError']),
    );

    await expect(
      testEnv.recordFeedback(END_USER_ID, KEY, 'negative'),
    ).rejects.toThrow('Feedback recording was cancelled');
  });
});
