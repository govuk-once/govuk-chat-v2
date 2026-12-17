import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import type { createConversation } from './conversations.ts';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const END_USER_ID = crypto.randomUUID();

const testEnv = {} as {
  createConversation: typeof createConversation;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const conversationsModule = await import('./conversations.ts');
  testEnv.createConversation = conversationsModule.createConversation;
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
