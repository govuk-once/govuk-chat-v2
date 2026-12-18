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
import type { conversationStore } from './conversation-store.ts';
import { MessageCursor } from './message-cursor.ts';
import type { getMessagePage } from './messages.ts';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const PAGE_SIZE = 100;

const CONVERSATION_ID = crypto.randomUUID();

const testEnv = {} as {
  getMessagePage: typeof getMessagePage;
  conversationStore: typeof conversationStore;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const messagesModule = await import('./messages.ts');
  testEnv.getMessagePage = messagesModule.getMessagePage;
  const storeModule = await import('./conversation-store.ts');
  testEnv.conversationStore = storeModule.conversationStore;
});

afterAll(() => {
  vi.useRealTimers();
});

// Reading reactions follows each query that returns an assistant message.
beforeEach(() => {
  send.mockResolvedValue(batchGetResponse());
});

interface StoredItem {
  messageId: string;
  addedAt: string;
}

// The item ElectroDB stores for a message, keys included. Messages alternate
// user then assistant, oldest first, a second apart.
function storedMessage(index: number): StoredItem {
  return testEnv.conversationStore.entities.message
    .put({
      conversationId: CONVERSATION_ID,
      messageId: crypto.randomUUID(),
      messageType: index % 2 === 0 ? 'user' : 'assistant',
      addedAt: new Date(NOW.getTime() + index * 1000).toISOString(),
      blocks: [{ id: crypto.randomUUID(), type: 'textBlock' }],
      expiresAt: NOW_SECONDS + 1,
    })
    .params<{ Item: StoredItem }>().Item;
}

function conversationOf(count: number): StoredItem[] {
  return Array.from({ length: count }, (_, index) => storedMessage(index));
}

function batchGetResponse(items: unknown[] = []) {
  return { Responses: { 'test-chat-api': items }, UnprocessedKeys: {} };
}

// Answers the query with the items in the order DynamoDB would read them.
function queryReturns(items: StoredItem[]) {
  send.mockResolvedValueOnce({ Items: items });
}

interface QueryInput {
  KeyConditionExpression: string;
  ScanIndexForward: boolean;
  ExpressionAttributeValues: Record<string, unknown>;
}

function sentQuery(): QueryInput {
  return (send.mock.calls[0][0] as { input: QueryInput }).input;
}

function ids(items: Array<{ messageId: string }>): string[] {
  return items.map(({ messageId }) => messageId);
}

describe('getMessagePage', () => {
  it('returns a whole conversation that fits on a page, oldest first, with no cursors', async () => {
    const conversation = conversationOf(4);
    queryReturns(conversation.toReversed());

    const page = await testEnv.getMessagePage(CONVERSATION_ID);

    expect(sentQuery().ScanIndexForward).toBe(false);
    expect(ids(page.messages)).toEqual(ids(conversation));
    expect(page.earlier).toBeUndefined();
    expect(page.later).toBeUndefined();
  });

  it('returns the latest page with a cursor to the messages before it', async () => {
    const conversation = conversationOf(PAGE_SIZE + 1);
    queryReturns(conversation.toReversed());

    const page = await testEnv.getMessagePage(CONVERSATION_ID);

    expect(ids(page.messages)).toEqual(ids(conversation.slice(1)));
    expect(page.earlier).toEqual(MessageCursor.before(conversation[1]));
    expect(page.later).toBeUndefined();
  });

  it('reads back from a before cursor, with a cursor to the messages after it', async () => {
    const conversation = conversationOf(3);
    const cursor = MessageCursor.before(conversation[2]);
    queryReturns(conversation.slice(0, 2).toReversed());

    const page = await testEnv.getMessagePage(CONVERSATION_ID, cursor);

    expect(sentQuery()).toMatchObject({
      ScanIndexForward: false,
      KeyConditionExpression: expect.stringContaining('<'),
    });
    expect(ids(page.messages)).toEqual(ids(conversation.slice(0, 2)));
    expect(page.earlier).toBeUndefined();
    expect(page.later).toEqual(MessageCursor.after(conversation[1]));
  });

  it('reads on from an after cursor, with cursors either side when there are more', async () => {
    const conversation = conversationOf(PAGE_SIZE + 2);
    const cursor = MessageCursor.after(conversation[0]);
    queryReturns(conversation.slice(1));

    const page = await testEnv.getMessagePage(CONVERSATION_ID, cursor);

    expect(sentQuery()).toMatchObject({
      ScanIndexForward: true,
      KeyConditionExpression: expect.stringContaining('>'),
    });
    expect(ids(page.messages)).toEqual(
      ids(conversation.slice(1, PAGE_SIZE + 1)),
    );
    expect(page.earlier).toEqual(MessageCursor.before(conversation[1]));
    expect(page.later).toEqual(MessageCursor.after(conversation[PAGE_SIZE]));
  });

  it('returns an empty page without cursors', async () => {
    queryReturns([]);

    const page = await testEnv.getMessagePage(CONVERSATION_ID);

    expect(page).toEqual({ messages: [] });
  });

  it('gives assistant messages the feedback given on them', async () => {
    const conversation = conversationOf(4);
    queryReturns(conversation.toReversed());
    const [, firstAnswer, , secondAnswer] = conversation;
    const feedback = testEnv.conversationStore.entities.feedback
      .put({
        conversationId: CONVERSATION_ID,
        messageId: secondAnswer.messageId,
        reaction: 'negative',
        createdAt: NOW.toISOString(),
        expiresAt: NOW_SECONDS + 1,
      })
      .params<{ Item: unknown }>().Item;
    send.mockResolvedValueOnce(batchGetResponse([feedback]));

    const page = await testEnv.getMessagePage(CONVERSATION_ID);

    const keys = (
      send.mock.calls[1][0] as {
        input: {
          RequestItems: Record<string, { Keys: Array<{ sk: string }> }>;
        };
      }
    ).input.RequestItems['test-chat-api'].Keys;
    expect(keys).toHaveLength(2);
    expect(
      page.messages.find(
        ({ messageId }) => messageId === firstAnswer.messageId,
      ),
    ).not.toHaveProperty('feedback');
    expect(
      page.messages.find(
        ({ messageId }) => messageId === secondAnswer.messageId,
      ),
    ).toMatchObject({ feedback: { reaction: 'negative' } });
  });
});
