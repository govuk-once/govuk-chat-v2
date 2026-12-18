import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import type { createConversation, findConversation } from './conversations.ts';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();

const testEnv = {} as {
  createConversation: typeof createConversation;
  findConversation: typeof findConversation;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const conversationsModule = await import('./conversations.ts');
  testEnv.createConversation = conversationsModule.createConversation;
  testEnv.findConversation = conversationsModule.findConversation;
});

afterAll(() => {
  vi.useRealTimers();
});

interface SentInput {
  Item?: Record<string, unknown>;
  ConditionExpression?: string;
}

function sentInput(): SentInput {
  return (send.mock.calls[0]?.[0] as { input: SentInput }).input;
}

describe('createConversation', () => {
  it('stores a new conversation for a day, failing if its id is taken', async () => {
    send.mockResolvedValueOnce({});

    const conversationId = await testEnv.createConversation(END_USER_ID);

    const { Item, ConditionExpression } = sentInput();
    expect(Item).toMatchObject({
      conversationId,
      endUserId: END_USER_ID,
      expiresAt: NOW_SECONDS + 86_400,
    });
    expect(ConditionExpression).toMatch(/attribute_not_exists/);
  });
});

// ElectroDB only returns a read item whose entity identifier attributes
// match, so a stored item needs them to be found.
function storedConversation(overrides: Record<string, unknown> = {}) {
  return {
    pk: `$agentic-chat#conversationid_${CONVERSATION_ID}`,
    sk: '$conversation_1',
    conversationId: CONVERSATION_ID,
    endUserId: END_USER_ID,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    expiresAt: NOW_SECONDS + 1,
    __edb_e__: 'conversation',
    __edb_v__: '1',
    ...overrides,
  };
}

describe('findConversation', () => {
  it("returns the end user's conversation, with when its messages were added", async () => {
    const messageTimes = {
      firstMessageAt: '2026-12-17T11:00:00.000Z',
      lastMessageAt: '2026-12-17T11:30:00.000Z',
    };
    send.mockResolvedValueOnce({ Item: storedConversation(messageTimes) });

    await expect(
      testEnv.findConversation(END_USER_ID, CONVERSATION_ID),
    ).resolves.toEqual({ conversationId: CONVERSATION_ID, ...messageTimes });
  });

  it.each([
    ['is absent', undefined],
    [
      "is another end user's",
      storedConversation({ endUserId: crypto.randomUUID() }),
    ],
    ['has expired', storedConversation({ expiresAt: NOW_SECONDS })],
  ])('returns nothing when the conversation %s', async (_case, Item) => {
    send.mockResolvedValueOnce({ Item });

    await expect(
      testEnv.findConversation(END_USER_ID, CONVERSATION_ID),
    ).resolves.toBeUndefined();
  });
});
