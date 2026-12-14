import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Context } from 'aws-lambda';
import type {
  NewConversation,
  StoredConversation,
} from '../../persistence/conversations.ts';
import {
  apiGatewayProxyEventFixture,
  parsedBody,
  type StandardHandler,
} from '../../test-utils/api-gateway.ts';

const testEnv = {} as { handler: StandardHandler };

const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();
const FIRST_MESSAGE_AT = '2026-12-14T09:00:00.000Z';
const MESSAGES_URL = `/agentic-chat/conversations/${CONVERSATION_ID}/messages`;

const createConversation = vi
  .fn<(conversation: NewConversation) => Promise<StoredConversation>>()
  .mockImplementation(async ({ firstMessageAt }) => ({
    conversationId: CONVERSATION_ID,
    firstMessageAt,
  }));

beforeAll(async () => {
  vi.doMock('../../persistence/conversations.ts', () => ({
    createConversation,
  }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const handlerModule = await import('./create-conversation.ts');
  testEnv.handler = handlerModule.handler as unknown as StandardHandler;
});

function mediaType(version: string): string {
  return `application/vnd.agentic-chat+json; version=${version}`;
}

async function createConversationRequest(
  body: unknown,
  headers: Record<string, string> = {},
) {
  return testEnv.handler(
    apiGatewayProxyEventFixture(JSON.stringify(body), {
      'end-user-id': END_USER_ID,
      ...headers,
    }),
    {} as Context,
  );
}

describe('create conversation', () => {
  it('creates a 2026-12-01 conversation for a request without a version', async () => {
    const response = await createConversationRequest({});

    expect(createConversation).toHaveBeenCalledWith({
      endUserId: END_USER_ID,
      firstMessageAt: undefined,
    });
    expect(response.statusCode).toBe(201);
    expect(response.headers?.['Content-Type']).toBe(mediaType('2026-12-01'));
    expect(parsedBody(response)).toEqual({
      id: CONVERSATION_ID,
      type: 'conversation',
      messagesUrl: MESSAGES_URL,
    });
  });

  it('stores firstMessageAt and shows the message timestamps for 2027-03-01', async () => {
    const response = await createConversationRequest(
      { firstMessageAt: FIRST_MESSAGE_AT },
      {
        'content-type': mediaType('2027-03-01'),
        accept: mediaType('2027-03-01'),
      },
    );

    expect(createConversation).toHaveBeenCalledWith({
      endUserId: END_USER_ID,
      firstMessageAt: FIRST_MESSAGE_AT,
    });
    expect(response.statusCode).toBe(201);
    expect(response.headers?.['Content-Type']).toBe(mediaType('2027-03-01'));
    expect(parsedBody(response)).toEqual({
      id: CONVERSATION_ID,
      type: 'conversation',
      firstMessageAt: FIRST_MESSAGE_AT,
      // eslint-disable-next-line unicorn/no-null -- the contract sends null for a conversation without messages
      lastMessageAt: null,
      messagesUrl: MESSAGES_URL,
    });
  });

  it('refuses a request its version rejects, without creating a conversation', async () => {
    const response = await createConversationRequest(
      {},
      { 'content-type': mediaType('2027-03-01') },
    );

    expect(response.statusCode).toBe(422);
    expect(createConversation).not.toHaveBeenCalled();
  });
});
