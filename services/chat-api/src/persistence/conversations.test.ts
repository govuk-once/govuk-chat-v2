import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../test-utils/dynamodb.ts';
import type { createConversation } from './conversations.ts';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const A_YEAR_AHEAD = Math.floor(NOW.getTime() / 1000) + 31_536_000;
const END_USER_ID = crypto.randomUUID();
const FIRST_MESSAGE_AT = '2026-12-14T09:00:00.000Z';

const testEnv = {} as { createConversation: typeof createConversation };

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

interface PutInput {
  Item: Record<string, unknown>;
  ConditionExpression: string;
}

function putInput(): PutInput {
  const [command] = send.mock.calls[0] as [{ input: PutInput }];
  return command.input;
}

describe('createConversation', () => {
  it('creates a conversation under a new id, refusing to overwrite one', async () => {
    send.mockResolvedValueOnce({});

    const conversation = await testEnv.createConversation({
      endUserId: END_USER_ID,
      firstMessageAt: FIRST_MESSAGE_AT,
    });

    const { Item, ConditionExpression } = putInput();
    expect(Item).toMatchObject({
      pk: `$conversation-store#conversationid_${conversation.conversationId}`,
      endUserId: END_USER_ID,
      firstMessageAt: FIRST_MESSAGE_AT,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      expiresAt: A_YEAR_AHEAD,
    });
    expect(ConditionExpression).toMatch(/attribute_not_exists/);
    expect(conversation).toMatchObject({ firstMessageAt: FIRST_MESSAGE_AT });
  });
});
