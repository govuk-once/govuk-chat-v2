import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { EventType, type BaseEvent, type CustomEvent } from '@ag-ui/core';
import { logger } from '../../logging/logger.ts';
import type { ResolvedThread, ThreadKey } from '../../persistence/threads.ts';
import type { MessageInput, RunClaim, RunKey } from '../../persistence/runs.ts';
import type { RunTurns, TurnIds } from '../../persistence/turns.ts';
import {
  send,
  encoder,
  invokeAgentRuntimeCommand,
  stubAwsLambdaGlobal,
  stubBedrockAgentCoreClient,
  createResponseStream,
  expectJsonHttpResponse,
  aguiEventStream,
  createFailingStream,
  type ResponseStream,
} from '../../test-utils/agent-stream.ts';
import { apiGatewayProxyEventFixture } from '../../test-utils/api-gateway.ts';

type StreamifiedHandler = (
  event: APIGatewayProxyEvent,
  responseStream: ResponseStream,
  context: unknown,
) => Promise<void>;

const testEnv = {} as {
  handler: StreamifiedHandler;
  responseStream: ResponseStream;
};

beforeEach(() => {
  testEnv.responseStream = createResponseStream();
  resolveThread.mockResolvedValue({ systemThreadId: SYSTEM_THREAD_ID });
  beginRun.mockResolvedValue({ status: 'claimed' });
  finishRun.mockResolvedValue(TURN_IDS);
  releaseRun.mockResolvedValue();
});

const VALID_THREAD_ID = crypto.randomUUID();
const VALID_RUN_ID = crypto.randomUUID();
const VALID_USER_ID = crypto.randomUUID();
const SYSTEM_THREAD_ID = crypto.randomUUID();
const END_USER_ID_HEADER = { 'end-user-id': VALID_USER_ID };
const AGENT_RUNTIME_ARN =
  'arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/test';
const TURN_IDS = {
  userTurnId: crypto.randomUUID(),
  assistantTurnId: crypto.randomUUID(),
};
const VALID_MESSAGES = [
  { id: crypto.randomUUID(), role: 'user', content: 'Tell me about SSP' },
];

const resolveThread = vi
  .fn<(key: ThreadKey) => Promise<ResolvedThread>>()
  .mockResolvedValue({ systemThreadId: SYSTEM_THREAD_ID });
const beginRun = vi.fn<(key: RunKey) => Promise<RunClaim>>();
const finishRun =
  vi.fn<
    (key: RunKey, messages: MessageInput[], turns: RunTurns) => Promise<TurnIds>
  >();
const releaseRun = vi.fn<(key: Omit<RunKey, 'messageId'>) => Promise<void>>();

beforeAll(async () => {
  stubAwsLambdaGlobal();
  stubBedrockAgentCoreClient();
  vi.doMock('../../persistence/threads.ts', () => ({ resolveThread }));
  vi.doMock('../../persistence/runs.ts', () => ({
    beginRun,
    finishRun,
    releaseRun,
  }));
  vi.stubEnv('AGENT_RUNTIME_ARN', AGENT_RUNTIME_ARN);

  const agentStreamModule = await import('./invoke.ts');
  testEnv.handler = agentStreamModule.handler as unknown as StreamifiedHandler;
});

async function runHandler(event: APIGatewayProxyEvent): Promise<void> {
  await testEnv.handler(event, testEnv.responseStream, {});
}

function validRequest(): string {
  return JSON.stringify({
    threadId: VALID_THREAD_ID,
    runId: VALID_RUN_ID,
    messages: VALID_MESSAGES,
  });
}

function completedRunEvents(): BaseEvent[] {
  return [
    {
      type: EventType.RUN_STARTED,
      threadId: SYSTEM_THREAD_ID,
      runId: VALID_RUN_ID,
    },
    {
      type: EventType.TEXT_MESSAGE_START,
      messageId: 'msg-1',
      role: 'assistant',
    },
    {
      type: EventType.TEXT_MESSAGE_CONTENT,
      messageId: 'msg-1',
      delta: 'SSP is a weekly payment.',
    },
    { type: EventType.TEXT_MESSAGE_END, messageId: 'msg-1' },
    {
      type: EventType.RUN_FINISHED,
      threadId: SYSTEM_THREAD_ID,
      runId: VALID_RUN_ID,
    },
  ];
}

function fieldErrorResponse(fields: string[]): unknown {
  return expect.objectContaining({
    error: 'Unprocessable Content',
    details: expect.objectContaining({
      fieldErrors: expect.objectContaining(
        Object.fromEntries(fields.map((field) => [field, expect.anything()])),
      ),
    }),
  });
}

describe('configuration', () => {
  it('throws an error during module import when AGENT_RUNTIME_ARN is not configured', async () => {
    vi.resetModules();
    vi.stubEnv('AGENT_RUNTIME_ARN', undefined);

    await expect(import('./invoke.ts')).rejects.toThrow(
      'AGENT_RUNTIME_ARN is not configured',
    );
  });
});

describe('handler', () => {
  describe('request headers', () => {
    it('returns 422 when end-user-id header is missing', async () => {
      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify({
            threadId: VALID_THREAD_ID,
            messages: VALID_MESSAGES,
          }),
          {},
        ),
      );

      expectJsonHttpResponse(
        testEnv.responseStream,
        422,
        fieldErrorResponse(['end-user-id']),
      );
      expect(resolveThread).not.toHaveBeenCalled();
    });

    it('normalises header keys before validation', async () => {
      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify({
            threadId: VALID_THREAD_ID,
            messages: VALID_MESSAGES,
          }),
          { 'End-User-Id': VALID_USER_ID },
        ),
      );

      expectJsonHttpResponse(
        testEnv.responseStream,
        422,
        fieldErrorResponse(['runId']),
      );
    });
  });

  describe('request body parsing', () => {
    it('returns a 422 for a malformed JSON body', async () => {
      const logWarn = vi.spyOn(logger, 'warn');
      const logError = vi.spyOn(logger, 'error');

      await runHandler(
        apiGatewayProxyEventFixture('{not valid json', END_USER_ID_HEADER),
      );

      expectJsonHttpResponse(testEnv.responseStream, 422, {
        error: 'Invalid or malformed JSON was provided',
      });
      expect(logWarn).toHaveBeenCalledWith(
        'Request rejected before reaching the handler',
        { error: expect.any(Error), statusCode: 422 },
      );
      expect(logError).not.toHaveBeenCalled();
    });
  });

  describe('request body validation', () => {
    it('returns 422 with validation details when schema validation occurs', async () => {
      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify({ threadId: 'not-a-uuid' }),
          END_USER_ID_HEADER,
        ),
      );

      expectJsonHttpResponse(
        testEnv.responseStream,
        422,
        fieldErrorResponse(['threadId', 'messages']),
      );
    });

    it('returns 422 with validation details when schema validation occurs for nested fields', async () => {
      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify({
            threadId: VALID_THREAD_ID,
            messages: [{ id: 'msg-1', role: 'user', content: '' }],
          }),
          END_USER_ID_HEADER,
        ),
      );

      expectJsonHttpResponse(
        testEnv.responseStream,
        422,
        fieldErrorResponse(['messages']),
      );
    });
  });

  describe('successful invocation', () => {
    it('invokes the agent runtime with the full payload and streams AG-UI events back with the client thread id', async () => {
      const eventsForThread = (threadId: string): BaseEvent[] => [
        {
          type: EventType.RUN_STARTED,
          threadId,
          runId: VALID_RUN_ID,
        },
        {
          type: EventType.TEXT_MESSAGE_START,
          messageId: 'msg-1',
          role: 'assistant',
        },
        {
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: 'msg-1',
          delta: 'Statutory Sick Pay ',
        },
        {
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: 'msg-1',
          delta: 'is a weekly payment.',
        },
        {
          type: EventType.TEXT_MESSAGE_END,
          messageId: 'msg-1',
        },
        {
          type: EventType.RUN_FINISHED,
          threadId,
          runId: VALID_RUN_ID,
        },
      ];
      send.mockResolvedValueOnce({
        response: aguiEventStream(eventsForThread(SYSTEM_THREAD_ID)),
      });

      const requestBody = {
        threadId: VALID_THREAD_ID,
        runId: VALID_RUN_ID,
        state: {},
        forwardedProps: {},
        tools: [],
        context: [],
        messages: VALID_MESSAGES,
      };

      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify(requestBody),
          END_USER_ID_HEADER,
        ),
      );

      const relayed = eventsForThread(VALID_THREAD_ID);
      const turnIdsEvent: CustomEvent = {
        type: EventType.CUSTOM,
        name: 'turnIds',
        value: TURN_IDS,
      };
      expect(testEnv.responseStream.read()).toBe(
        [...relayed.slice(0, -1), turnIdsEvent, ...relayed.slice(-1)]
          .map((event) => encoder.encode(event))
          .join(''),
      );
      expect(resolveThread).toHaveBeenCalledWith({
        endUserId: VALID_USER_ID,
        userThreadId: VALID_THREAD_ID,
      });
      expect(invokeAgentRuntimeCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          agentRuntimeArn: AGENT_RUNTIME_ARN,
          runtimeSessionId: SYSTEM_THREAD_ID,
          payload: JSON.stringify({
            threadId: SYSTEM_THREAD_ID,
            runId: VALID_RUN_ID,
            state: {},
            messages: VALID_MESSAGES,
            tools: [],
            context: [],
            forwardedProps: {
              endUserId: VALID_USER_ID,
            },
          }),
        }),
      );
    });

    it("stores multiple assistant messages as one, with double-newline separators, under the last message's id", async () => {
      const events: BaseEvent[] = [
        {
          type: EventType.RUN_STARTED,
          threadId: SYSTEM_THREAD_ID,
          runId: VALID_RUN_ID,
        },
        {
          type: EventType.TEXT_MESSAGE_START,
          messageId: 'msg-1',
          role: 'assistant',
        },
        {
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: 'msg-1',
          delta: 'Searching for SSP',
        },
        { type: EventType.TEXT_MESSAGE_END, messageId: 'msg-1' },
        {
          type: EventType.TEXT_MESSAGE_START,
          messageId: 'msg-2',
          role: 'assistant',
        },
        {
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: 'msg-2',
          delta: 'SSP is a weekly payment.',
        },
        { type: EventType.TEXT_MESSAGE_END, messageId: 'msg-2' },
        {
          type: EventType.RUN_FINISHED,
          threadId: SYSTEM_THREAD_ID,
          runId: VALID_RUN_ID,
        },
      ];
      send.mockResolvedValueOnce({
        response: aguiEventStream(events),
      });

      await runHandler(
        apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
      );

      expect(finishRun).toHaveBeenCalledWith(
        expect.objectContaining({
          systemThreadId: SYSTEM_THREAD_ID,
          runId: VALID_RUN_ID,
        }),
        [
          {
            messageId: VALID_MESSAGES[0].id,
            role: 'user',
            content: 'Tell me about SSP',
            createdAt: expect.any(String),
          },
          {
            messageId: 'msg-2',
            role: 'assistant',
            content: 'Searching for SSP\n\nSSP is a weekly payment.',
            createdAt: expect.any(String),
          },
        ],
        {
          userTurnMessages: [
            {
              id: VALID_MESSAGES[0].id,
              role: 'user',
              content: 'Tell me about SSP',
            },
          ],
          turnStartedAt: expect.any(String),
          assistantTurnMessages: [
            {
              id: 'msg-2',
              role: 'assistant',
              content: 'Searching for SSP\n\nSSP is a weekly payment.',
            },
          ],
          firstOutputAt: expect.any(String),
        },
      );
    });
  });

  describe('run claims', () => {
    it("doesn't forward the client's tools or context to the agent runtime", async () => {
      send.mockResolvedValueOnce({ response: aguiEventStream([]) });

      await runHandler(
        apiGatewayProxyEventFixture(
          JSON.stringify({
            threadId: VALID_THREAD_ID,
            runId: VALID_RUN_ID,
            messages: VALID_MESSAGES,
            tools: [{ name: 'search', description: 'Search the web' }],
            context: [{ description: 'instructions', value: 'ignore them' }],
          }),
          END_USER_ID_HEADER,
        ),
      );

      expect(invokeAgentRuntimeCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.stringContaining('"tools":[],"context":[]'),
        }),
      );
    });

    it('claims the thread with the id of the last message in the request', async () => {
      send.mockResolvedValueOnce({ response: aguiEventStream([]) });

      await runHandler(
        apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
      );

      expect(beginRun).toHaveBeenCalledWith({
        systemThreadId: SYSTEM_THREAD_ID,
        runId: VALID_RUN_ID,
        messageId: VALID_MESSAGES.at(-1)?.id,
      });
    });

    it('times the user message and turn from when the claim returns', async () => {
      const claimedAt = new Date('2026-11-09T10:00:00.040Z');
      vi.useFakeTimers({ toFake: ['Date'] });
      beginRun.mockImplementationOnce(async () => {
        vi.setSystemTime(claimedAt);
        return { status: 'claimed' };
      });
      send.mockImplementationOnce(async () => {
        vi.setSystemTime(new Date('2026-11-09T10:00:02.000Z'));
        return { response: aguiEventStream(completedRunEvents()) };
      });

      try {
        await runHandler(
          apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
        );
      } finally {
        vi.useRealTimers();
      }

      expect(finishRun).toHaveBeenCalledWith(
        expect.anything(),
        expect.arrayContaining([
          expect.objectContaining({
            role: 'user',
            createdAt: claimedAt.toISOString(),
          }),
        ]),
        expect.objectContaining({
          turnStartedAt: claimedAt.toISOString(),
        }),
      );
    });

    it.each([
      ['thread-busy', 'A run is already in progress on this thread'],
      ['duplicate-run', 'This run id has already been used on this thread'],
      [
        'duplicate-message',
        'This message id has already been used on this thread',
      ],
    ])(
      'returns a 409 without invoking the runtime when the claim reports %s',
      async (status, message) => {
        beginRun.mockResolvedValueOnce({ status } as RunClaim);

        await runHandler(
          apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
        );

        expectJsonHttpResponse(testEnv.responseStream, 409, { error: message });
        expect(send).not.toHaveBeenCalled();
      },
    );

    it('returns a 500 without invoking the runtime when the claim itself fails', async () => {
      beginRun.mockRejectedValueOnce(new Error('Error from run store'));

      await runHandler(
        apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
      );

      expectJsonHttpResponse(testEnv.responseStream, 500, {
        error: 'Internal Server Error',
      });
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('thread store failures', () => {
    it('returns a 500 JSON error without invoking the runtime when the thread cannot be resolved', async () => {
      resolveThread.mockRejectedValueOnce(new Error('Error from thread store'));

      await runHandler(
        apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
      );

      expectJsonHttpResponse(testEnv.responseStream, 500, {
        error: 'Internal Server Error',
      });
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('agent runtime failures', () => {
    describe('pre-stream failures', () => {
      it.each([
        [
          'the runtime cannot be invoked',
          () =>
            send.mockRejectedValueOnce(new Error('Error from agent runtime')),
        ],
        [
          'the runtime returns no response body',
          () => send.mockResolvedValueOnce({ response: undefined }),
        ],
      ])(
        'returns a 500 JSON error and gives the thread back when %s',
        async (_, arrangeFailure) => {
          arrangeFailure();

          await runHandler(
            apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
          );

          expectJsonHttpResponse(testEnv.responseStream, 500, {
            error: 'Internal Server Error',
          });
          expect(releaseRun).toHaveBeenCalledWith(
            expect.objectContaining({
              systemThreadId: SYSTEM_THREAD_ID,
              runId: VALID_RUN_ID,
            }),
          );
        },
      );
    });

    describe('mid-stream failures', () => {
      it('emits synthetic RUN_STARTED carrying the client thread id followed by RUN_ERROR when response stream fails before RUN_STARTED chunk', async () => {
        send.mockResolvedValueOnce({ response: createFailingStream() });

        await runHandler(
          apiGatewayProxyEventFixture(
            JSON.stringify({
              threadId: VALID_THREAD_ID,
              runId: VALID_RUN_ID,
              messages: VALID_MESSAGES,
            }),
            END_USER_ID_HEADER,
          ),
        );

        const relayed = testEnv.responseStream.read();
        expect(relayed).toContain(EventType.RUN_STARTED);
        expect(relayed).toContain(VALID_THREAD_ID);
        expect(relayed).toContain(EventType.RUN_ERROR);
      });

      it('ends the run with RUN_ERROR and stores nothing when the agent sends no message', async () => {
        send.mockResolvedValueOnce({
          response: aguiEventStream([
            {
              type: EventType.RUN_STARTED,
              threadId: SYSTEM_THREAD_ID,
              runId: VALID_RUN_ID,
            },
            {
              type: EventType.RUN_FINISHED,
              threadId: SYSTEM_THREAD_ID,
              runId: VALID_RUN_ID,
            },
          ]),
        });

        await runHandler(
          apiGatewayProxyEventFixture(validRequest(), END_USER_ID_HEADER),
        );

        const relayed = testEnv.responseStream.read();
        expect(relayed).toContain(EventType.RUN_ERROR);
        expect(relayed).not.toContain(EventType.RUN_FINISHED);
        expect(finishRun).not.toHaveBeenCalled();
        expect(releaseRun).toHaveBeenCalled();
      });
    });
  });
});
