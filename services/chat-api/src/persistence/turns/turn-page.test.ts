import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import { TurnCursor } from '../../schemas/turn-cursor.ts';
import type { threadStore } from '../thread-store.ts';
import type { getTurnPage } from './turn-page.ts';

const NOW = new Date('2026-09-03T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);

const SYSTEM_THREAD_ID = crypto.randomUUID();

const testEnv = {} as {
  getTurnPage: typeof getTurnPage;
  threadStore: typeof threadStore;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const turnPageModule = await import('./turn-page.ts');
  testEnv.getTurnPage = turnPageModule.getTurnPage;
  const threadStoreModule = await import('../thread-store.ts');
  testEnv.threadStore = threadStoreModule.threadStore;
});

afterAll(() => {
  vi.useRealTimers();
});

// Reading reactions follows each query that returns an assistant turn
beforeEach(() => {
  send.mockResolvedValue(batchGetResponse());
});

interface StoredTurnItem {
  pk: string;
  sk: string;
  gsi1pk: string;
  gsi1sk: string;
  turnId: string;
  sender: 'user' | 'assistant';
  createdAt: string;
  messages: unknown;
}

// The item ElectroDB stores for a turn, keys included
function storedTurn(
  turnId: string,
  sender: 'user' | 'assistant',
  createdAt: string,
): StoredTurnItem {
  const turn = {
    systemThreadId: SYSTEM_THREAD_ID,
    turnId,
    runId: 'run-1',
    createdAt,
    expiresAt: NOW_SECONDS + 31_536_000,
  };
  const message = { id: `message-${turnId}`, content: turnId };
  const put =
    sender === 'user'
      ? testEnv.threadStore.entities.userTurn.put({
          ...turn,
          sender,
          messages: [{ ...message, role: 'user' }],
        })
      : testEnv.threadStore.entities.assistantTurn.put({
          ...turn,
          sender,
          messages: [{ ...message, role: 'assistant' }],
          firstOutputAt: createdAt,
        });
  return put.params<{ Item: StoredTurnItem }>().Item;
}

// A user turn then an assistant turn per run, oldest first, a second apart
function threadOf(count: number) {
  return Array.from({ length: count }, (_, index) =>
    storedTurn(
      `turn-${String(index).padStart(3, '0')}`,
      index % 2 === 0 ? 'user' : 'assistant',
      new Date(NOW.getTime() + index * 1000).toISOString(),
    ),
  );
}

interface StoredFeedbackItem {
  pk: string;
  sk: string;
  createdAt: string;
}

// The item ElectroDB stores for a positive reaction to a turn, keys included
function storedFeedback(turnId: string): StoredFeedbackItem {
  return testEnv.threadStore.entities.turnFeedback
    .put({
      systemThreadId: SYSTEM_THREAD_ID,
      turnId,
      reaction: 'positive',
      createdAt: NOW.toISOString(),
      expiresAt: NOW_SECONDS + 31_536_000,
    })
    .params<{ Item: StoredFeedbackItem }>().Item;
}

function batchGetResponse(items: StoredFeedbackItem[] = []) {
  return { Responses: { 'test-chat-api': items }, UnprocessedKeys: {} };
}

function lastEvaluatedKey(turn: StoredTurnItem) {
  const { pk, sk, gsi1pk, gsi1sk } = turn;
  return { pk, sk, gsi1pk, gsi1sk };
}

interface QueryInput {
  IndexName?: string;
  KeyConditionExpression: string;
  ExpressionAttributeValues: Record<string, unknown>;
  ScanIndexForward?: boolean;
  Limit?: number;
  ExclusiveStartKey?: Record<string, string>;
}

function sentQueryInput(call = 0): QueryInput {
  return (send.mock.calls[call][0] as { input: QueryInput }).input;
}

function sentQueryCount(): number {
  return send.mock.calls.filter(
    ([command]) =>
      'KeyConditionExpression' in (command as { input: object }).input,
  ).length;
}

function sortKeyValues(): unknown[] {
  const input = sentQueryInput();
  return input.KeyConditionExpression.matchAll(/:sk\d/g)
    .map(([placeholder]) => input.ExpressionAttributeValues[placeholder])
    .toArray();
}

function turnIds(turns: { turnId: string }[]): string[] {
  return turns.map(({ turnId }) => turnId);
}

describe('getTurnPage', () => {
  describe('without a start', () => {
    it('queries the collection for the newest turns, descending, reading one more than a page', async () => {
      send.mockResolvedValueOnce({ Items: [] });

      await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(sentQueryInput()).toMatchObject({
        IndexName: 'gsi1',
        ScanIndexForward: false,
        Limit: 101,
      });
      expect(sortKeyValues()).toEqual(['$threadturns']);
    });

    it('returns the turns oldest first, with no positions, when fewer than 101 come back', async () => {
      const thread = threadOf(3);
      send.mockResolvedValueOnce({ Items: thread.toReversed() });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(result).toEqual({
        turns: thread.map(({ turnId, sender, createdAt, messages }) => ({
          turnId,
          sender,
          createdAt,
          messages,
        })),
      });
    });

    it('drops the oldest read and returns an earlier position, but no later one, when 101 come back', async () => {
      const thread = threadOf(101);
      send.mockResolvedValueOnce({ Items: thread.toReversed() });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(turnIds(result.turns)).toEqual(turnIds(thread.slice(1)));
      expect(result.earlier).toEqual(TurnCursor.before(thread[1]));
      expect(result.later).toBeUndefined();
    });

    it('queries again from where a short response stopped, so the page stays full', async () => {
      const thread = threadOf(101).toReversed();
      send
        .mockResolvedValueOnce({
          Items: thread.slice(0, 50),
          LastEvaluatedKey: lastEvaluatedKey(thread[49]),
        })
        .mockResolvedValueOnce({ Items: thread.slice(50) });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(sentQueryInput(1).ExclusiveStartKey).toEqual(
        lastEvaluatedKey(thread[49]),
      );
      expect(sentQueryCount()).toBe(2);
      expect(result.turns).toHaveLength(100);
      expect(result.earlier).toEqual(TurnCursor.before(thread[99]));
    });

    it('merges the turns in createdAt order, then turn id', async () => {
      const createdAt = NOW.toISOString();
      const sameTime = [
        storedTurn('turn-b', 'assistant', createdAt),
        storedTurn('turn-a', 'user', createdAt),
      ];
      const earlier = storedTurn(
        'turn-z',
        'assistant',
        new Date(NOW.getTime() - 1000).toISOString(),
      );
      send.mockResolvedValueOnce({ Items: [...sameTime, earlier] });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(turnIds(result.turns)).toEqual(['turn-z', 'turn-a', 'turn-b']);
    });
  });

  describe('with a before start', () => {
    let start: TurnCursor;

    beforeAll(() => {
      start = TurnCursor.before(threadOf(102)[101]);
    });

    it('queries the collection from its first turn up to the start, descending, reading one more than a page', async () => {
      send.mockResolvedValueOnce({ Items: [] });

      await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(sentQueryInput()).toMatchObject({
        IndexName: 'gsi1',
        ScanIndexForward: false,
        Limit: 101,
      });
      const [lower, upper] = sortKeyValues();
      expect(lower).toBe('$threadturns#createdat_');
      expect(upper).toContain(start.turnId);
    });

    it('returns the turns oldest first, with only a later position, when fewer than 101 come back', async () => {
      const thread = threadOf(3);
      send.mockResolvedValueOnce({ Items: thread.toReversed() });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(turnIds(result.turns)).toEqual(turnIds(thread));
      expect(result.earlier).toBeUndefined();
      expect(result.later).toEqual(TurnCursor.after(thread[2]));
    });

    it('drops the oldest read and returns both positions when 101 come back', async () => {
      const thread = threadOf(101);
      send.mockResolvedValueOnce({ Items: thread.toReversed() });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(turnIds(result.turns)).toEqual(turnIds(thread.slice(1)));
      expect(result.earlier).toEqual(TurnCursor.before(thread[1]));
      expect(result.later).toEqual(TurnCursor.after(thread[100]));
    });
  });

  describe('with an after start', () => {
    let thread: StoredTurnItem[];
    let start: TurnCursor;

    beforeAll(() => {
      thread = threadOf(102);
      start = TurnCursor.after(thread[0]);
    });

    it('queries the collection above the start, ascending, reading one more than a page', async () => {
      send.mockResolvedValueOnce({ Items: [] });

      await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(sentQueryInput()).toMatchObject({
        IndexName: 'gsi1',
        ScanIndexForward: true,
        Limit: 101,
      });
      expect(sortKeyValues()).toEqual([expect.stringContaining(start.turnId)]);
    });

    it('leaves out the turn at the start, which the query reads too', async () => {
      send.mockResolvedValueOnce({ Items: thread.slice(0, 4) });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(turnIds(result.turns)).toEqual(turnIds(thread.slice(1, 4)));
      expect(result.earlier).toEqual(TurnCursor.before(thread[1]));
      expect(result.later).toBeUndefined();
    });

    it('drops the newest read and returns both positions when 101 come back after the start', async () => {
      send.mockResolvedValueOnce({ Items: thread });

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID, start);

      expect(turnIds(result.turns)).toEqual(turnIds(thread.slice(1, 101)));
      expect(result.earlier).toEqual(TurnCursor.before(thread[1]));
      expect(result.later).toEqual(TurnCursor.after(thread[100]));
    });
  });

  it.each(['before', 'after'] as const)(
    'returns no positions for an empty page with a %s start',
    async (direction) => {
      send.mockResolvedValueOnce({ Items: [] });

      const result = await testEnv.getTurnPage(
        SYSTEM_THREAD_ID,
        TurnCursor[direction](threadOf(1)[0]),
      );

      expect(result).toEqual({ turns: [] });
    },
  );

  describe('feedback', () => {
    it('attaches each reaction to its assistant turn, read consistently', async () => {
      const thread = threadOf(4);
      const feedback = storedFeedback(thread[3].turnId);
      send
        .mockResolvedValueOnce({ Items: thread.toReversed() })
        .mockResolvedValueOnce(batchGetResponse([feedback]));

      const result = await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(send.mock.calls[1][0]).toMatchObject({
        input: {
          RequestItems: { 'test-chat-api': { ConsistentRead: true } },
        },
      });
      expect(
        result.turns.map((turn) =>
          turn.sender === 'assistant' ? turn.feedback : undefined,
        ),
      ).toEqual([
        undefined,
        undefined,
        undefined,
        { reaction: 'positive', createdAt: feedback.createdAt },
      ]);
    });

    it('skips reading reactions when the page has no assistant turns', async () => {
      send.mockResolvedValueOnce({ Items: threadOf(1) });

      await testEnv.getTurnPage(SYSTEM_THREAD_ID);

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('throws when any reaction keys come back unprocessed', async () => {
      const thread = threadOf(2);
      const { pk, sk } = storedFeedback(thread[1].turnId);
      send.mockResolvedValueOnce({ Items: thread }).mockResolvedValueOnce({
        Responses: { 'test-chat-api': [] },
        UnprocessedKeys: { 'test-chat-api': { Keys: [{ pk, sk }] } },
      });

      await expect(testEnv.getTurnPage(SYSTEM_THREAD_ID)).rejects.toThrow();
    });
  });
});
