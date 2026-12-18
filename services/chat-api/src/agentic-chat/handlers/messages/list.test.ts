import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
  Context,
} from 'aws-lambda';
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
import { MessageCursor } from '../../persistence/message-cursor.ts';
import type { ListedMessage, MessagePage } from '../../persistence/messages.ts';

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
const getMessagePage =
  vi.fn<
    (conversationId: string, from?: MessageCursor) => Promise<MessagePage>
  >();

beforeAll(async () => {
  vi.doMock('../../persistence/conversations.ts', () => ({
    findConversation,
  }));
  vi.doMock('../../persistence/messages.ts', () => ({ getMessagePage }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const listModule = await import('./list.ts');
  testEnv.handler = listModule.handler as unknown as StandardHandler;
});

function message(
  messageType: 'user' | 'assistant',
  overrides: Partial<ListedMessage> = {},
): ListedMessage {
  return {
    messageId: crypto.randomUUID(),
    addedAt: '2026-12-18T12:00:00.000Z',
    messageType,
    blocks: [
      {
        id: crypto.randomUUID(),
        type: 'textBlock',
        content: { type: 'textContent', text: 'Hello', format: 'plain' },
      },
    ],
    ...overrides,
  } as ListedMessage;
}

const POSITION = {
  addedAt: '2026-12-18T12:00:00.000Z',
  messageId: crypto.randomUUID(),
};

beforeEach(() => {
  findConversation.mockResolvedValue({ conversationId: CONVERSATION_ID });
  getMessagePage.mockResolvedValue({ messages: [] });
});

function listEvent(
  queryStringParameters?: Record<string, string>,
): APIGatewayProxyEvent {
  return {
    ...apiGatewayProxyEventFixture(undefined, VALID_HEADERS, {
      httpMethod: 'GET',
      pathParameters: { conversationId: CONVERSATION_ID },
      queryStringParameters,
    }),
    // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
    resource: `/agentic-chat/v${DEFAULT_API_VERSION}/conversations/{conversationId}/messages`,
  };
}

async function runHandler(event: APIGatewayProxyEvent) {
  return testEnv.handler(event, {} as Context);
}

function messagesPage(response: APIGatewayProxyResult) {
  return getSchema('MessagesPage', DEFAULT_API_VERSION).parse(
    parsedBody(response),
  ) as {
    messages: Array<Record<string, unknown>>;
    earlierMessagesUrl?: string;
    laterMessagesUrl?: string;
  };
}

// The cursor a client would send back from a page's URL.
function cursorIn(url = ''): string {
  return new URL(url, 'https://example.com').searchParams.get('cursor') ?? '';
}

describe('listing messages', () => {
  it('gives an assistant message its feedback, or the URL to give some', async () => {
    const withFeedback = message('assistant', {
      feedback: { reaction: 'positive', createdAt: POSITION.addedAt },
    });
    const withoutFeedback = message('assistant');
    getMessagePage.mockResolvedValue({
      messages: [message('user'), withFeedback, withoutFeedback],
    });

    const response = await runHandler(listEvent());

    expect(response.statusCode).toBe(200);
    const [user, answered, unanswered] = messagesPage(response).messages;
    expect(user).not.toHaveProperty('feedback');
    expect(user).not.toHaveProperty('feedbackUrl');
    expect(answered).toMatchObject({
      feedback: { type: 'feedback', reaction: 'positive' },
    });
    expect(answered).not.toHaveProperty('feedbackUrl');
    expect(unanswered.feedbackUrl).toContain(withoutFeedback.messageId);
  });

  it("links to the pages either side, by cursors that read back as the page's own", async () => {
    const earlier = MessageCursor.before(POSITION);
    const later = MessageCursor.after(POSITION);
    getMessagePage.mockResolvedValue({ messages: [], earlier, later });

    const page = messagesPage(await runHandler(listEvent()));

    for (const [url, cursor] of [
      [page.earlierMessagesUrl, earlier],
      [page.laterMessagesUrl, later],
    ] as const) {
      getMessagePage.mockClear();
      await runHandler(listEvent({ cursor: cursorIn(url) }));
      expect(getMessagePage).toHaveBeenCalledWith(CONVERSATION_ID, cursor);
    }
  });

  it('leaves out the links to pages that there are none of', async () => {
    const page = messagesPage(await runHandler(listEvent()));

    expect(getMessagePage).toHaveBeenCalledWith(CONVERSATION_ID, undefined);
    expect(page).not.toHaveProperty('earlierMessagesUrl');
    expect(page).not.toHaveProperty('laterMessagesUrl');
  });

  it('returns not found for a conversation the end user does not have', async () => {
    findConversation.mockResolvedValue(undefined);

    const response = await runHandler(listEvent());

    expect(response.statusCode).toBe(404);
    expect(getMessagePage).not.toHaveBeenCalled();
  });

  it('returns a validation error for a cursor it did not give', async () => {
    const response = await runHandler(listEvent({ cursor: 'bm90IGpzb24' }));

    expect(response.statusCode).toBe(422);
    expect(() =>
      getSchema('HttpValidationError', DEFAULT_API_VERSION).parse(
        parsedBody(response),
      ),
    ).not.toThrow();
    expect(getMessagePage).not.toHaveBeenCalled();
  });
});
