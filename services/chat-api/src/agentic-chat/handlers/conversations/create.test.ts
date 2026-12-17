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

const testEnv = {} as { handler: StandardHandler };

const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();
const VALID_HEADERS = { 'end-user-id': END_USER_ID };

const createConversation = vi.fn<(endUserId: string) => Promise<string>>();

beforeAll(async () => {
  vi.doMock('../../persistence/conversations.ts', () => ({
    createConversation,
  }));
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');

  const createModule = await import('./create.ts');
  testEnv.handler = createModule.handler as unknown as StandardHandler;
});

beforeEach(() => {
  createConversation.mockResolvedValue(CONVERSATION_ID);
});

function createEvent({
  body = '{}',
  headers = VALID_HEADERS,
}: {
  body?: string;
  headers?: Record<string, string>;
} = {}): APIGatewayProxyEvent {
  return {
    ...apiGatewayProxyEventFixture(body, headers),
    resource: `/agentic-chat/v${DEFAULT_API_VERSION}/conversations`,
  };
}

async function runHandler(event: APIGatewayProxyEvent) {
  return testEnv.handler(event, {} as Context);
}

describe('creating a conversation', () => {
  it("creates the end user's conversation and returns it", async () => {
    const response = await runHandler(createEvent());

    expect(createConversation).toHaveBeenCalledWith(END_USER_ID);
    expect(response.statusCode).toBe(201);
    const body = parsedBody(response);
    expect(() =>
      getSchema('Conversation', DEFAULT_API_VERSION).parse(body),
    ).not.toThrow();
    expect(body).toMatchObject({ id: CONVERSATION_ID });
  });
});

describe('rejected requests', () => {
  it.each([
    ['the end-user-id header is missing', { headers: {} }],
    ["the body has fields the version doesn't allow", { body: '{"a":1}' }],
  ])('returns a validation error when %s', async (_case, overrides) => {
    const response = await runHandler(createEvent(overrides));

    expect(response.statusCode).toBe(422);
    expect(() =>
      getSchema('HttpValidationError', DEFAULT_API_VERSION).parse(
        parsedBody(response),
      ),
    ).not.toThrow();
    expect(createConversation).not.toHaveBeenCalled();
  });

  it('returns an agentic chat error for a request the parser rejects', async () => {
    const response = await runHandler(
      createEvent({
        headers: { ...VALID_HEADERS, 'content-type': 'text/plain' },
      }),
    );

    expect(response.statusCode).toBe(415);
    expect(() =>
      getSchema('HttpError', DEFAULT_API_VERSION).parse(parsedBody(response)),
    ).not.toThrow();
  });
});
