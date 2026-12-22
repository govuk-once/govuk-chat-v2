import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import type { agenticChatStore } from './agentic-chat-store.ts';
import type {
  ConversationItem,
  createConversation,
  findEndUserConversation,
} from './conversations.ts';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();

const testEnv = {} as {
  agenticChatStore: typeof agenticChatStore;
  createConversation: typeof createConversation;
  findEndUserConversation: typeof findEndUserConversation;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const conversationsModule = await import('./conversations.ts');
  testEnv.createConversation = conversationsModule.createConversation;
  testEnv.findEndUserConversation = conversationsModule.findEndUserConversation;
  const storeModule = await import('./agentic-chat-store.ts');
  testEnv.agenticChatStore = storeModule.agenticChatStore;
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

// As the store writes a conversation, so it's read back the way it would be
// from the table.
function storedConversation(overrides: Partial<ConversationItem> = {}) {
  return testEnv.agenticChatStore.entities.conversation
    .put({
      conversationId: CONVERSATION_ID,
      endUserId: END_USER_ID,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      expiresAt: NOW_SECONDS + 1,
      ...overrides,
    })
    .params().Item;
}

describe('findEndUserConversation', () => {
  it("returns the end user's conversation", async () => {
    send.mockResolvedValueOnce({ Item: storedConversation() });

    await expect(
      testEnv.findEndUserConversation(END_USER_ID, CONVERSATION_ID),
    ).resolves.toMatchObject({ conversationId: CONVERSATION_ID });
  });

  it('returns nothing when the conversation is absent', async () => {
    send.mockResolvedValueOnce({});

    await expect(
      testEnv.findEndUserConversation(END_USER_ID, CONVERSATION_ID),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["is another end user's", { endUserId: crypto.randomUUID() }],
    ['has expired', { expiresAt: NOW_SECONDS }],
  ])('returns nothing when the conversation %s', async (_case, overrides) => {
    send.mockResolvedValueOnce({ Item: storedConversation(overrides) });

    await expect(
      testEnv.findEndUserConversation(END_USER_ID, CONVERSATION_ID),
    ).resolves.toBeUndefined();
  });
});
