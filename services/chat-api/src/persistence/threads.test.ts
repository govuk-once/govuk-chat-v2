import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../test-utils/dynamodb.ts';
import type { lookupThread, resolveThread } from './threads.ts';

const NOW = new Date('2026-09-03T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const A_YEAR_AHEAD = NOW_SECONDS + 31_536_000;

const KEY = { endUserId: 'user-1', userThreadId: 'thread-1' };
const MAPPING_KEY = {
  pk: '$chat-api#enduserid_user-1',
  sk: '$threadmapping_1#userthreadid_thread-1',
};
const STORED_SYSTEM_THREAD_ID = crypto.randomUUID();

const testEnv = {} as {
  lookupThread: typeof lookupThread;
  resolveThread: typeof resolveThread;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const threadsModule = await import('./threads.ts');
  testEnv.lookupThread = threadsModule.lookupThread;
  testEnv.resolveThread = threadsModule.resolveThread;
});

afterAll(() => {
  vi.useRealTimers();
});

// ElectroDB only returns a read item whose entity identifier attributes
// match, so a stored item needs them to be found.
function storedMapping(expiresAt = NOW_SECONDS + 1) {
  return {
    ...MAPPING_KEY,
    ...KEY,
    systemThreadId: STORED_SYSTEM_THREAD_ID,
    expiresAt,
    __edb_e__: 'threadMapping',
    __edb_v__: '1',
  };
}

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

interface SentInput {
  Key?: Record<string, string>;
  TransactItems?: Array<{ Put?: WriteItem; Update?: WriteItem }>;
}

function sentInputs(): SentInput[] {
  return send.mock.calls.map((call) => (call[0] as { input: SentInput }).input);
}

function writes(input: SentInput, kind: 'Put' | 'Update'): WriteItem[] {
  const items = input.TransactItems ?? expect.fail('Expected a transaction');
  return items.map(
    (item) => item[kind] ?? expect.fail(`Expected a ${kind} transact item`),
  );
}

describe('resolveThread', () => {
  describe('when the mapping exists and has not expired', () => {
    it('returns the stored system id and refreshes the expiry on both records', async () => {
      send
        .mockResolvedValueOnce({ Item: storedMapping() })
        .mockResolvedValueOnce({});

      const result = await testEnv.resolveThread(KEY);

      expect(result).toEqual({ systemThreadId: STORED_SYSTEM_THREAD_ID });
      const [read, write] = sentInputs();
      expect(read.Key).toEqual(MAPPING_KEY);
      const [mappingUpdate, systemThreadIdUpdate] = writes(write, 'Update');
      expect(mappingUpdate.Key).toEqual(MAPPING_KEY);
      expect(systemThreadIdUpdate.Key).toEqual({
        pk: `$chat-api#systemthreadid_${STORED_SYSTEM_THREAD_ID}`,
        sk: '$uniquesystemthreadid_1',
      });
      for (const update of [mappingUpdate, systemThreadIdUpdate]) {
        expect(update.ConditionExpression).toMatch(/attribute_exists/);
        expect(Object.values(update.ExpressionAttributeValues)).toContain(
          A_YEAR_AHEAD,
        );
      }
    });

    it('returns the stored system id when the refresh conflicts with a concurrent transaction', async () => {
      send
        .mockResolvedValueOnce({ Item: storedMapping() })
        .mockRejectedValueOnce(
          transactionCancelled(['TransactionConflict', 'None']),
        );

      await expect(testEnv.resolveThread(KEY)).resolves.toEqual({
        systemThreadId: STORED_SYSTEM_THREAD_ID,
      });
    });

    it.each([
      [
        'a record is missing',
        ['TransactionConflict', 'ConditionalCheckFailed'],
      ],
      ['the cancellation is not a conflict', ['ThrottlingError', 'None']],
    ])(
      'throws when the refresh transaction is cancelled because %s',
      async (_description, codes) => {
        send
          .mockResolvedValueOnce({ Item: storedMapping() })
          .mockRejectedValueOnce(transactionCancelled(codes));

        await expect(testEnv.resolveThread(KEY)).rejects.toThrow(
          `refresh was cancelled: ${codes.join(', ')}`,
        );
      },
    );
  });

  describe('when the mapping does not exist', () => {
    it('creates both records in one conditional transaction with a new system id', async () => {
      send.mockResolvedValueOnce({}).mockResolvedValueOnce({});

      const { systemThreadId } = await testEnv.resolveThread(KEY);

      const [, write] = sentInputs();
      const [mappingPut, systemThreadIdPut] = writes(write, 'Put');
      expect(mappingPut.Item).toMatchObject({
        ...MAPPING_KEY,
        systemThreadId,
        expiresAt: A_YEAR_AHEAD,
      });
      expect(systemThreadIdPut.Item).toMatchObject({
        pk: `$chat-api#systemthreadid_${systemThreadId}`,
        sk: '$uniquesystemthreadid_1',
        endUserId: KEY.endUserId,
        expiresAt: A_YEAR_AHEAD,
      });
      for (const put of [mappingPut, systemThreadIdPut]) {
        expect(put.ConditionExpression).toMatch(
          /attribute_not_exists\(.+\) OR .+ <= /,
        );
        expect(Object.values(put.ExpressionAttributeValues)).toContain(
          NOW_SECONDS,
        );
      }
    });

    it('treats an expired mapping as absent and creates a new thread', async () => {
      send
        .mockResolvedValueOnce({ Item: storedMapping(NOW_SECONDS) })
        .mockResolvedValueOnce({});

      const { systemThreadId } = await testEnv.resolveThread(KEY);

      expect(systemThreadId).not.toBe(STORED_SYSTEM_THREAD_ID);
      const [, write] = sentInputs();
      expect(write.TransactItems?.[0].Put).toBeDefined();
    });

    it.each([
      [
        'ConditionalCheckFailed on the mapping',
        ['ConditionalCheckFailed', 'None'],
      ],
      ['TransactionConflict', ['None', 'TransactionConflict']],
    ])(
      'adopts the winning id after losing the create race with %s',
      async (_description, codes) => {
        send
          .mockResolvedValueOnce({})
          .mockRejectedValueOnce(transactionCancelled(codes))
          .mockResolvedValueOnce({ Item: storedMapping() })
          .mockResolvedValueOnce({});

        const result = await testEnv.resolveThread(KEY);

        expect(result).toEqual({ systemThreadId: STORED_SYSTEM_THREAD_ID });
        const inputs = sentInputs();
        expect(inputs).toHaveLength(4);
        expect(inputs[3].TransactItems?.[0].Update).toBeDefined();
      },
    );

    it('throws rather than retrying again when the second create is also cancelled', async () => {
      send
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(
          transactionCancelled(['ConditionalCheckFailed', 'None']),
        )
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(
          transactionCancelled(['ConditionalCheckFailed', 'None']),
        );

      await expect(testEnv.resolveThread(KEY)).rejects.toThrow(/twice/);
      expect(send).toHaveBeenCalledTimes(4);
    });

    it('throws without retrying when the cancellation is not a lost race', async () => {
      send
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(
          transactionCancelled(['ThrottlingError', 'None']),
        );

      await expect(testEnv.resolveThread(KEY)).rejects.toThrow(
        'creation was cancelled: ThrottlingError, None',
      );
      expect(send).toHaveBeenCalledTimes(2);
    });
  });
});

describe('lookupThread', () => {
  it('returns the system thread id when the mapping exists and has not expired', async () => {
    send.mockResolvedValueOnce({ Item: storedMapping() });

    const result = await testEnv.lookupThread(KEY);

    expect(result).toEqual({ systemThreadId: STORED_SYSTEM_THREAD_ID });
  });

  it('returns undefined when no mapping exists', async () => {
    send.mockResolvedValueOnce({});

    const result = await testEnv.lookupThread(KEY);

    expect(result).toBeUndefined();
  });

  it('returns undefined when the mapping has expired', async () => {
    send.mockResolvedValueOnce({ Item: storedMapping(NOW_SECONDS) });

    const result = await testEnv.lookupThread(KEY);

    expect(result).toBeUndefined();
  });
});
