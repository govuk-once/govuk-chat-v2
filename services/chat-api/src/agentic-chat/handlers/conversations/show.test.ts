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
import type { ConversationItem } from '../../persistence/conversations.ts';

const testEnv = {} as { handler: StandardHandler };

const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();
const VALID_HEADERS = { 'end-user-id': END_USER_ID };

const findEndUserConversation =
  vi.fn<
    (
      endUserId: string,
      conversationId: string,
    ) => Promise<ConversationItem | undefined>
  >();

beforeAll(async () => {
  vi.doMock('../../persistence/conversations.ts', () => ({
    findEndUserConversation,
  }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const showModule = await import('./show.ts');
  testEnv.handler = showModule.handler as unknown as StandardHandler;
});

beforeEach(() => {
  findEndUserConversation.mockResolvedValue({
    conversationId: CONVERSATION_ID,
    endUserId: END_USER_ID,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    expiresAt: 1_800_000_000,
  });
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

    expect(findEndUserConversation).toHaveBeenCalledWith(
      END_USER_ID,
      CONVERSATION_ID,
    );
    expect(response.statusCode).toBe(200);
    const body = parsedBody(response);
    expect(() =>
      getSchema('Conversation', DEFAULT_API_VERSION).parse(body),
    ).not.toThrow();
    expect(body).toMatchObject({ id: CONVERSATION_ID });
  });

  it('returns not found for a conversation the end user does not have', async () => {
    findEndUserConversation.mockResolvedValue(undefined);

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
    expect(findEndUserConversation).not.toHaveBeenCalled();
  });
});
