import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import {
  DEFAULT_API_VERSION,
  getSchema,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type {
  InvokeClaim,
  InvokeKey,
  MessageExchange,
} from '../../persistence/invokes.ts';
import {
  asyncChunks,
  createResponseStream,
  invokeAgentRuntimeCommand,
  send,
  stubAwsLambdaGlobal,
  stubBedrockAgentCoreClient,
  type ResponseStream,
} from '../../../test-utils/agent-stream.ts';
import { apiGatewayProxyEventFixture } from '../../../test-utils/api-gateway.ts';

type StreamifiedHandler = (
  event: APIGatewayProxyEvent,
  responseStream: ResponseStream,
  context: unknown,
) => Promise<void>;

const testEnv = {} as {
  handler: StreamifiedHandler;
  responseStream: ResponseStream;
};

const END_USER_ID = crypto.randomUUID();
const CONVERSATION_ID = crypto.randomUUID();
const VALID_HEADERS = { 'end-user-id': END_USER_ID };
const AGENT_RUNTIME_ARN =
  'arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/test';
const MESSAGE_TEXT = 'Tell me about Statutory Sick Pay';

const beginInvoke =
  vi.fn<(endUserId: string, key: InvokeKey) => Promise<InvokeClaim>>();
const finishInvoke =
  vi.fn<(key: InvokeKey, exchange: MessageExchange) => Promise<void>>();
const releaseInvoke = vi.fn<(key: InvokeKey) => Promise<void>>();

beforeAll(async () => {
  stubAwsLambdaGlobal();
  stubBedrockAgentCoreClient();
  vi.doMock('../../persistence/invokes.ts', () => ({
    beginInvoke,
    finishInvoke,
    releaseInvoke,
  }));
  vi.stubEnv('AGENT_RUNTIME_ARN', AGENT_RUNTIME_ARN);

  const createModule = await import('./create.ts');
  testEnv.handler = createModule.handler as unknown as StreamifiedHandler;
});

beforeEach(() => {
  testEnv.responseStream = createResponseStream();
  beginInvoke.mockResolvedValue({ status: 'claimed' });
  finishInvoke.mockResolvedValue();
  releaseInvoke.mockResolvedValue();
});

const textBlock = {
  id: crypto.randomUUID(),
  type: 'textBlock',
  content: {
    type: 'textContent',
    text: 'SSP is paid weekly.',
    format: 'markdown',
  },
};

function succeedingAgent() {
  return asyncChunks(
    [
      { type: 'invokeStartedEvent', invokeId: 'invoke-1' },
      { type: 'textBlockEvent', block: textBlock },
      { type: 'invokeSucceededEvent' },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`),
  );
}

function createEvent({
  body = { type: 'textInput', content: MESSAGE_TEXT },
  conversationId = CONVERSATION_ID,
}: {
  body?: Record<string, unknown>;
  conversationId?: string;
} = {}): APIGatewayProxyEvent {
  return {
    ...apiGatewayProxyEventFixture(JSON.stringify(body), VALID_HEADERS, {
      pathParameters: { conversationId },
    }),
    // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
    resource: `/agentic-chat/v${DEFAULT_API_VERSION}/conversations/{conversationId}/messages`,
  };
}

async function runHandler(event: APIGatewayProxyEvent): Promise<void> {
  await testEnv.handler(event, testEnv.responseStream, {});
}

function errorBody(schemaName: 'HttpError' | 'HttpValidationError'): unknown {
  return getSchema(schemaName, DEFAULT_API_VERSION).parse(
    JSON.parse(testEnv.responseStream.read()),
  );
}

describe('configuration', () => {
  it('throws during module import when AGENT_RUNTIME_ARN is not configured', async () => {
    vi.resetModules();
    vi.stubEnv('AGENT_RUNTIME_ARN', undefined);

    await expect(import('./create.ts')).rejects.toThrow(
      'AGENT_RUNTIME_ARN is not configured',
    );
  });
});

describe('adding a message', () => {
  it("invokes the agent in the conversation's session with just the end user's input", async () => {
    send.mockResolvedValueOnce({ response: succeedingAgent() });

    await runHandler(
      createEvent({
        body: {
          type: 'textInput',
          content: MESSAGE_TEXT,
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    );

    const [{ runtimeSessionId, payload }] = invokeAgentRuntimeCommand.mock
      .calls[0] as [{ runtimeSessionId: string; payload: string }];
    expect(runtimeSessionId).toBe(CONVERSATION_ID);
    expect(JSON.parse(payload)).toEqual({
      endUserId: END_USER_ID,
      input: { type: 'textInput', content: MESSAGE_TEXT },
    });
  });

  it("streams the assistant message and stores the end user's message under the claim", async () => {
    send.mockResolvedValueOnce({ response: succeedingAgent() });

    await runHandler(createEvent());

    expect(testEnv.responseStream.statusCode).toBe(200);
    expect(testEnv.responseStream.headers).toMatchObject({
      'Content-Type': 'text/event-stream',
    });
    expect(testEnv.responseStream.read()).toContain(
      'event: invokeSucceededEvent',
    );

    const [endUserId, key] = beginInvoke.mock.calls[0];
    expect(endUserId).toBe(END_USER_ID);
    expect(finishInvoke).toHaveBeenCalledWith(key, {
      userMessage: {
        messageId: key.userMessageId,
        addedAt: expect.any(String),
        blocks: [
          {
            id: expect.any(String),
            type: 'textBlock',
            content: {
              type: 'textContent',
              text: MESSAGE_TEXT,
              format: 'plain',
            },
          },
        ],
      },
      assistantMessage: expect.objectContaining({ blocks: [textBlock] }),
    });
  });

  it('names the user message by the idempotency key', async () => {
    const idempotencyKey = crypto.randomUUID();
    send.mockResolvedValueOnce({ response: succeedingAgent() });

    await runHandler(
      createEvent({
        body: { type: 'textInput', content: MESSAGE_TEXT, idempotencyKey },
      }),
    );

    expect(beginInvoke).toHaveBeenCalledWith(END_USER_ID, {
      conversationId: CONVERSATION_ID,
      userMessageId: idempotencyKey,
    });
  });

  it('times the user message from when the claim returns', async () => {
    const claimedAt = new Date('2026-12-18T12:00:05.000Z');
    beginInvoke.mockImplementation(async () => {
      vi.setSystemTime(claimedAt);
      return { status: 'claimed' };
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'));
    send.mockResolvedValueOnce({ response: succeedingAgent() });

    try {
      await runHandler(createEvent());
    } finally {
      vi.useRealTimers();
    }

    expect(finishInvoke.mock.calls[0][1].userMessage.addedAt).toBe(
      claimedAt.toISOString(),
    );
  });
});

describe('rejected messages', () => {
  it.each([
    ['conversation-not-found', 404],
    ['conversation-busy', 423],
    ['message-already-added', 409],
  ] as const)(
    'returns an error without invoking the agent when the claim is %s',
    async (status, statusCode) => {
      beginInvoke.mockResolvedValue({ status });

      await runHandler(createEvent());

      expect(testEnv.responseStream.statusCode).toBe(statusCode);
      expect(() => errorBody('HttpError')).not.toThrow();
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['the conversation id is not a UUID', { conversationId: 'not-a-uuid' }],
    ['the message is empty', { body: { type: 'textInput', content: '' } }],
  ])('returns a validation error when %s', async (_case, overrides) => {
    await runHandler(createEvent(overrides));

    expect(testEnv.responseStream.statusCode).toBe(422);
    expect(() => errorBody('HttpValidationError')).not.toThrow();
    expect(beginInvoke).not.toHaveBeenCalled();
  });

  it('releases the conversation and returns an error when the agent cannot be invoked', async () => {
    send.mockRejectedValueOnce(new Error('Runtime unavailable'));

    await runHandler(createEvent());

    expect(testEnv.responseStream.statusCode).toBe(500);
    expect(() => errorBody('HttpError')).not.toThrow();
    expect(releaseInvoke).toHaveBeenCalledWith(beginInvoke.mock.calls[0][1]);
  });
});
