import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIGatewayProxyEvent, Context } from 'aws-lambda';
import {
  DEFAULT_API_VERSION,
  getSchema,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import {
  apiGatewayProxyEventFixture,
  parsedBody,
  type StandardHandler,
} from '../../../test-utils/api-gateway.ts';
import type { StoredConversation } from '../../persistence/conversations.ts';

const testEnv = {} as { handler: StandardHandler };

const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();
const VALID_HEADERS = { 'end-user-id': END_USER_ID };

const findConversation =
  vi.fn<
    (
      endUserId: string,
      conversationId: string,
    ) => Promise<StoredConversation | undefined>
  >();

beforeAll(async () => {
  vi.doMock('../../persistence/conversations.ts', () => ({
    findConversation,
  }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const showModule = await import('./show.ts');
  testEnv.handler = showModule.handler as unknown as StandardHandler;
});

beforeEach(() => {
  findConversation.mockResolvedValue({ conversationId: CONVERSATION_ID });
});

function showEvent(
  conversationId: string = CONVERSATION_ID,
): APIGatewayProxyEvent {
  return {
    ...apiGatewayProxyEventFixture(undefined, VALID_HEADERS, {
      httpMethod: 'GET',
      pathParameters: { conversationId },
    }),
    // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
    resource: `/agentic-chat/v${DEFAULT_API_VERSION}/conversations/{conversationId}`,
  };
}

async function runHandler(event: APIGatewayProxyEvent) {
  return testEnv.handler(event, {} as Context);
}

describe('showing a conversation', () => {
  it("returns the end user's conversation", async () => {
    const response = await runHandler(showEvent());

    expect(findConversation).toHaveBeenCalledWith(END_USER_ID, CONVERSATION_ID);
    expect(response.statusCode).toBe(200);
    const body = parsedBody(response);
    expect(() =>
      getSchema('Conversation', DEFAULT_API_VERSION).parse(body),
    ).not.toThrow();
    expect(body).toMatchObject({ id: CONVERSATION_ID });
  });

  it('gives when its first and last messages were added', async () => {
    const messageTimes = {
      firstMessageAt: '2026-12-17T11:00:00.000Z',
      lastMessageAt: '2026-12-17T11:30:00.000Z',
    };
    findConversation.mockResolvedValue({
      conversationId: CONVERSATION_ID,
      ...messageTimes,
    });

    const response = await runHandler(showEvent());

    expect(
      getSchema('Conversation', DEFAULT_API_VERSION).parse(
        parsedBody(response),
      ),
    ).toMatchObject(messageTimes);
  });

  it('returns not found for a conversation the end user does not have', async () => {
    findConversation.mockResolvedValue(undefined);

    const response = await runHandler(showEvent());

    expect(response.statusCode).toBe(404);
    expect(() =>
      getSchema('HttpError', DEFAULT_API_VERSION).parse(parsedBody(response)),
    ).not.toThrow();
  });

  it('returns a validation error for a conversation id that is not a UUID', async () => {
    const response = await runHandler(showEvent('not-a-uuid'));

    expect(response.statusCode).toBe(422);
    expect(() =>
      getSchema('HttpValidationError', DEFAULT_API_VERSION).parse(
        parsedBody(response),
      ),
    ).not.toThrow();
    expect(findConversation).not.toHaveBeenCalled();
  });
});
