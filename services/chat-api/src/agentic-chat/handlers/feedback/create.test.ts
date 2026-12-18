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
import type {
  FeedbackOutcome,
  MessageKey,
  Reaction,
} from '../../persistence/feedback.ts';

const testEnv = {} as { handler: StandardHandler };

const END_USER_ID = crypto.randomUUID();
const KEY = {
  conversationId: crypto.randomUUID(),
  messageId: crypto.randomUUID(),
};
const VALID_HEADERS = { 'end-user-id': END_USER_ID };

const recordFeedback =
  vi.fn<
    (
      endUserId: string,
      key: MessageKey,
      reaction: Reaction,
    ) => Promise<FeedbackOutcome>
  >();

beforeAll(async () => {
  vi.doMock('../../persistence/feedback.ts', () => ({ recordFeedback }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const createModule = await import('./create.ts');
  testEnv.handler = createModule.handler as unknown as StandardHandler;
});

beforeEach(() => {
  recordFeedback.mockResolvedValue({
    status: 'recorded',
    feedback: { reaction: 'positive', createdAt: '2026-12-18T12:00:00.000Z' },
  });
});

function feedbackEvent({
  body = '{"reaction":"positive"}',
  messageId = KEY.messageId,
}: { body?: string; messageId?: string } = {}): APIGatewayProxyEvent {
  return {
    ...apiGatewayProxyEventFixture(body, VALID_HEADERS, {
      pathParameters: { conversationId: KEY.conversationId, messageId },
    }),
    // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
    resource: `/agentic-chat/v${DEFAULT_API_VERSION}/conversations/{conversationId}/messages/{messageId}/feedback`,
  };
}

async function runHandler(event: APIGatewayProxyEvent) {
  return testEnv.handler(event, {} as Context);
}

function parsedAs(schemaName: string, response: APIGatewayProxyResult) {
  return getSchema(schemaName, DEFAULT_API_VERSION).parse(parsedBody(response));
}

describe('giving feedback', () => {
  it("records the end user's reaction and returns it", async () => {
    const response = await runHandler(feedbackEvent());

    expect(recordFeedback).toHaveBeenCalledWith(END_USER_ID, KEY, 'positive');
    expect(response.statusCode).toBe(201);
    expect(parsedAs('Feedback', response)).toMatchObject({
      reaction: 'positive',
    });
  });

  it.each([
    ['conversation-not-found', 404],
    ['message-not-found', 404],
    ['already-given', 409],
  ] as const)('returns an error when it is %s', async (status, statusCode) => {
    recordFeedback.mockResolvedValue({ status });

    const response = await runHandler(feedbackEvent());

    expect(response.statusCode).toBe(statusCode);
    expect(() => parsedAs('HttpError', response)).not.toThrow();
  });

  it.each([
    ['the message id is not a UUID', { messageId: 'not-a-uuid' }],
    ['the reaction is not recognised', { body: '{"reaction":"neutral"}' }],
  ])('returns a validation error when %s', async (_case, overrides) => {
    const response = await runHandler(feedbackEvent(overrides));

    expect(response.statusCode).toBe(422);
    expect(() => parsedAs('HttpValidationError', response)).not.toThrow();
    expect(recordFeedback).not.toHaveBeenCalled();
  });
});
