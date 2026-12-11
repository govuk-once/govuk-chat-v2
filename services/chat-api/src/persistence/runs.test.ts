import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../test-utils/dynamodb.ts';
import type { beginRun, finishRun, releaseRun } from './runs.ts';
import type { RunTurns } from './turns.ts';

const NOW = new Date('2026-09-08T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const LEASE_SECONDS = 30;
const A_YEAR_AHEAD = NOW_SECONDS + 31_536_000;

const KEY = {
  systemThreadId: 'thread-1',
  runId: 'run-1',
  messageId: 'message-1',
};
const THREAD_PK = '$chat-api#systemthreadid_thread-1';

const testEnv = {} as {
  beginRun: typeof beginRun;
  finishRun: typeof finishRun;
  releaseRun: typeof releaseRun;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.stubEnv('RUN_LOCK_LEASE_SECONDS', String(LEASE_SECONDS));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const runsModule = await import('./runs.ts');
  testEnv.beginRun = runsModule.beginRun;
  testEnv.finishRun = runsModule.finishRun;
  testEnv.releaseRun = runsModule.releaseRun;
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
  ConditionExpression: string;
  ExpressionAttributeValues: Record<string, unknown>;
}

type TransactItem = {
  Put?: WriteItem;
  Delete?: WriteItem;
  ConditionCheck?: WriteItem;
};

function transactItems(): TransactItem[] {
  const input = send.mock.calls[0][0] as {
    input: { TransactItems?: TransactItem[] };
  };
  return input.input.TransactItems ?? expect.fail('Expected a transaction');
}

function putItems(): Record<string, unknown>[] {
  return transactItems().flatMap((item) =>
    item.Put?.Item ? [item.Put.Item] : [],
  );
}

function sentCommandInput(): { Key?: Record<string, string> } & WriteItem {
  const [call] = send.mock.calls;
  return (call[0] as { input: WriteItem & { Key?: Record<string, string> } })
    .input;
}

describe('configuration', () => {
  it('throws an error during module import when RUN_LOCK_LEASE_SECONDS is not configured', async () => {
    vi.resetModules();
    vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
    vi.stubEnv('RUN_LOCK_LEASE_SECONDS', undefined);

    await expect(import('./runs.ts')).rejects.toThrow(
      'RUN_LOCK_LEASE_SECONDS is not configured',
    );
  });
});

describe('beginRun', () => {
  it('claims the lock and checks the run and message ids in one transaction', async () => {
    send.mockResolvedValueOnce({});

    await expect(testEnv.beginRun(KEY)).resolves.toEqual({
      status: 'claimed',
    });

    const [lock, uniqueRunIdCheck, uniqueMessageIdCheck] = transactItems();
    expect(lock.Put?.Item).toMatchObject({
      pk: THREAD_PK,
      sk: '$runlock_1',
      runId: KEY.runId,
      expiresAt: NOW_SECONDS + LEASE_SECONDS,
    });
    expect(uniqueRunIdCheck.ConditionCheck?.Key).toEqual({
      pk: THREAD_PK,
      sk: '$uniquerunid_1#runid_run-1',
    });
    expect(uniqueMessageIdCheck.ConditionCheck?.Key).toEqual({
      pk: THREAD_PK,
      sk: '$uniquemessageid_1#messageid_message-1',
    });

    for (const item of [
      lock.Put,
      uniqueRunIdCheck.ConditionCheck,
      uniqueMessageIdCheck.ConditionCheck,
    ]) {
      expect(item?.ConditionExpression).toMatch(
        /attribute_not_exists\(.+\) OR .+ <= /,
      );
      expect(Object.values(item?.ExpressionAttributeValues ?? {})).toContain(
        NOW_SECONDS,
      );
    }
  });

  it.each([
    ['thread-busy', ['ConditionalCheckFailed', 'None', 'None']],
    ['thread-busy', ['None', 'None', 'TransactionConflict']],
    ['duplicate-run', ['None', 'ConditionalCheckFailed', 'None']],
    ['duplicate-message', ['None', 'None', 'ConditionalCheckFailed']],
  ])(
    'reports %s when the claim is cancelled with %j',
    async (status, codes) => {
      send.mockRejectedValueOnce(transactionCancelled(codes));

      await expect(testEnv.beginRun(KEY)).resolves.toEqual({ status });
    },
  );

  it('throws when the claim is cancelled for a reason that is not a conflict', async () => {
    send.mockRejectedValueOnce(
      transactionCancelled(['ThrottlingError', 'None', 'None']),
    );

    await expect(testEnv.beginRun(KEY)).rejects.toThrow(
      'Run claim was cancelled: ThrottlingError, None, None',
    );
  });
});

describe('finishRun', () => {
  const TURNS = {
    userTurnMessages: [{ id: KEY.messageId, role: 'user', content: 'Hi' }],
    turnStartedAt: '2026-09-08T11:59:58.000Z',
    assistantTurnMessages: [
      { id: 'message-2', role: 'assistant', content: 'Hi there' },
    ],
    firstOutputAt: '2026-09-08T11:59:59.000Z',
  } as const satisfies RunTurns;

  it('marks the run id as used and releases the lock in one transaction', async () => {
    send.mockResolvedValueOnce({});

    await testEnv.finishRun(KEY, TURNS);

    const uniqueRunIdItem = putItems().find(
      (item) => item.sk === '$uniquerunid_1#runid_run-1',
    );
    const lock = transactItems().find((item) => item.Delete)?.Delete;
    expect(uniqueRunIdItem).toMatchObject({
      pk: THREAD_PK,
      expiresAt: A_YEAR_AHEAD,
    });
    expect(lock?.Key).toEqual({ pk: THREAD_PK, sk: '$runlock_1' });
    expect(Object.values(lock?.ExpressionAttributeValues ?? {})).toContain(
      KEY.runId,
    );
  });

  it('throws when the completion is cancelled', async () => {
    send.mockRejectedValueOnce(
      transactionCancelled(['None', 'None', 'ConditionalCheckFailed']),
    );

    await expect(testEnv.finishRun(KEY, TURNS)).rejects.toThrow(
      'Run completion was cancelled',
    );
  });

  it('gives each turn a new id', async () => {
    send.mockResolvedValueOnce({});

    const turnIds = await testEnv.finishRun(KEY, TURNS);

    const items = putItems();
    const userTurn = items.find((item) => item.sender === 'user');
    const assistantTurn = items.find((item) => item.sender === 'assistant');
    expect(userTurn?.turnId).not.toBe(assistantTurn?.turnId);
    expect(turnIds).toEqual({
      userTurnId: userTurn?.turnId,
      assistantTurnId: assistantTurn?.turnId,
    });
  });

  it("records each stored message's id, on condition the thread hasn't used it", async () => {
    send.mockResolvedValueOnce({});

    await testEnv.finishRun(KEY, TURNS);

    const uniqueMessageIdPuts = transactItems().flatMap((item) =>
      item.Put?.Item?.messageId ? [item.Put] : [],
    );
    expect(uniqueMessageIdPuts.map((put) => put.Item?.messageId)).toEqual([
      KEY.messageId,
      'message-2',
    ]);
    for (const put of uniqueMessageIdPuts) {
      expect(put.ConditionExpression).toMatch(
        /attribute_not_exists\(.+\) OR .+ <= /,
      );
    }
  });

  it('times the user turn from when the run started, and the assistant turn from when it finishes', async () => {
    send.mockResolvedValueOnce({});

    await testEnv.finishRun(KEY, TURNS);

    const items = putItems();
    const userTurn = items.find((item) => item.sender === 'user');
    const assistantTurn = items.find((item) => item.sender === 'assistant');
    expect(userTurn?.createdAt).toBe(TURNS.turnStartedAt);
    expect(assistantTurn).toMatchObject({
      createdAt: NOW.toISOString(),
      firstOutputAt: TURNS.firstOutputAt,
    });
  });

  it.each<[string, unknown]>([
    [
      'user',
      {
        ...TURNS,
        userTurnMessages: [{ ...TURNS.userTurnMessages[0], createdAt: 'x' }],
      },
    ],
    [
      'assistant',
      {
        ...TURNS,
        assistantTurnMessages: [
          { ...TURNS.assistantTurnMessages[0], createdAt: 'x' },
        ],
      },
    ],
  ])('writes nothing when the %s turn fails its schema', async (_, turns) => {
    await expect(testEnv.finishRun(KEY, turns as RunTurns)).rejects.toThrow();

    expect(send).not.toHaveBeenCalled();
  });
});

describe('releaseRun', () => {
  it('deletes the lock only while this run still holds it', async () => {
    send.mockResolvedValueOnce({});

    await testEnv.releaseRun(KEY);

    const input = sentCommandInput();
    expect(input.Key).toEqual({ pk: THREAD_PK, sk: '$runlock_1' });
    expect(Object.values(input.ExpressionAttributeValues)).toContain(KEY.runId);
  });
});
