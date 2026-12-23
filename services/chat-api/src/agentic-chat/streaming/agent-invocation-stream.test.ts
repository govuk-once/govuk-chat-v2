import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_API_VERSION } from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser } from 'eventsource-parser';
import {
  asyncChunks,
  createFailingStream,
} from '../../test-utils/agent-stream.ts';
import { finishInvoke, releaseInvoke } from '../persistence/invokes.ts';
import { AgentInvocationStream } from './agent-invocation-stream.ts';
import type { ApiEvent } from './api-events.ts';

vi.mock(import('../persistence/invokes.ts'), () => ({
  finishInvoke: vi.fn(),
  releaseInvoke: vi.fn(),
}));

const KEY = {
  conversationId: crypto.randomUUID(),
  userMessageId: crypto.randomUUID(),
};
const USER_MESSAGE = {
  messageId: KEY.userMessageId,
  addedAt: '2026-12-18T12:00:00.000Z',
  blocks: [],
};
const BLOCK_ID = crypto.randomUUID();

const invokeStarted = { type: 'invokeStartedEvent', invokeId: 'invoke-1' };
const invokeSucceeded = { type: 'invokeSucceededEvent' };
const textBlock = {
  type: 'textBlockEvent',
  block: {
    id: BLOCK_ID,
    type: 'textBlock',
    content: { type: 'textContent', text: 'Hello', format: 'markdown' },
  },
};

function agentEventData(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function agentStream(events: unknown[]): AsyncGenerator<Buffer> {
  return asyncChunks(events.map((event) => agentEventData(event)));
}

function responseEvents(source: AsyncIterable<Uint8Array>) {
  return new AgentInvocationStream({
    apiVersion: DEFAULT_API_VERSION,
    key: KEY,
    userMessage: USER_MESSAGE,
    logContext: {},
  }).responseEvents(source);
}

async function stream(source: AsyncIterable<Uint8Array>): Promise<ApiEvent[]> {
  const events: ApiEvent[] = [];
  const parser = createParser({
    onEvent: ({ data }) => {
      events.push(JSON.parse(data) as ApiEvent);
    },
  });
  for await (const chunk of responseEvents(source)) {
    parser.feed(chunk);
  }
  return events;
}

function eventTypes(events: ApiEvent[]): string[] {
  return events.map((event) =>
    'updateType' in event ? `${event.type}:${event.updateType}` : event.type,
  );
}

describe('AgentInvocationStream', () => {
  describe('responseEvents', () => {
    it("relays the agent's events with the API's updates, and stores the messages on success", async () => {
      const events = await stream(
        agentStream([invokeStarted, textBlock, invokeSucceeded]),
      );

      expect(eventTypes(events)).toEqual([
        'invokeStartedEvent',
        'updateEvent:userMessage',
        'updateEvent:assistantMessage',
        'textBlockEvent',
        'updateEvent:assistantMessage',
        'invokeSucceededEvent',
      ]);
      const [key, { userMessage, assistantMessage }] =
        vi.mocked(finishInvoke).mock.calls[0];
      expect(key).toEqual(KEY);
      expect(userMessage).toEqual(USER_MESSAGE);
      expect(assistantMessage.blocks).toEqual([textBlock.block]);
      expect(events).toContainEqual(
        expect.objectContaining({
          updateType: 'assistantMessage',
          messageId: assistantMessage.messageId,
          addedAt: assistantMessage.addedAt,
        }),
      );
      expect(events).toContainEqual(
        expect.objectContaining({
          updateType: 'assistantMessage',
          feedbackUrl: expect.stringContaining(assistantMessage.messageId),
        }),
      );
      expect(releaseInvoke).not.toHaveBeenCalled();
    });

    it("drops an event the agent shouldn't send", async () => {
      const events = await stream(
        agentStream([
          invokeStarted,
          { type: 'toolCallEvent' },
          textBlock,
          invokeSucceeded,
        ]),
      );

      expect(eventTypes(events)).not.toContain('toolCallEvent');
    });

    it("relays the agent's failure and releases the conversation", async () => {
      const invokeFailed = { type: 'invokeFailedEvent', reason: 'Timed out' };

      const events = await stream(
        agentStream([invokeStarted, textBlock, invokeFailed]),
      );

      expect(events.at(-1)).toEqual(invokeFailed);
      expect(releaseInvoke).toHaveBeenCalledExactlyOnceWith(KEY);
      expect(finishInvoke).not.toHaveBeenCalled();
    });

    it.each([
      [
        'the stream fails',
        createFailingStream([agentEventData(invokeStarted)]),
      ],
      [
        'the stream ends without an outcome',
        agentStream([invokeStarted, textBlock]),
      ],
      [
        'the agent sends an invalid event',
        agentStream([invokeStarted, { type: 'textBlockEvent' }]),
      ],
      [
        'the message is incomplete',
        agentStream([
          invokeStarted,
          { type: 'textBlockStartedEvent', blockId: BLOCK_ID, format: 'plain' },
          invokeSucceeded,
        ]),
      ],
      ['the agent starts twice', agentStream([invokeStarted, invokeStarted])],
    ])(
      'ends with a failure, and releases the conversation, when %s',
      async (_case, source) => {
        const events = await stream(source);

        expect(eventTypes(events).at(0)).toBe('invokeStartedEvent');
        expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
        expect(releaseInvoke).toHaveBeenCalledExactlyOnceWith(KEY);
        expect(finishInvoke).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['the stream fails before the agent starts', createFailingStream()],
      ['the agent sends a block before it starts', agentStream([textBlock])],
    ])('opens the stream before its failure when %s', async (_case, source) => {
      const events = await stream(source);

      expect(eventTypes(events)).toEqual([
        'invokeStartedEvent',
        'invokeFailedEvent',
      ]);
      expect(releaseInvoke).toHaveBeenCalledOnce();
    });

    it('ends with a failure, and releases the conversation, when storing the messages fails', async () => {
      vi.mocked(finishInvoke).mockRejectedValueOnce(
        new Error('Storing failed'),
      );

      const events = await stream(
        agentStream([invokeStarted, textBlock, invokeSucceeded]),
      );

      expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
      expect(eventTypes(events)).not.toContain('invokeSucceededEvent');
      expect(releaseInvoke).toHaveBeenCalledOnce();
    });

    it('still ends with a failure when releasing the conversation fails', async () => {
      vi.mocked(releaseInvoke).mockRejectedValueOnce(
        new Error('Releasing failed'),
      );

      const events = await stream(createFailingStream());

      expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
    });

    it('releases the conversation when the client stops reading', async () => {
      const events = responseEvents(
        agentStream([invokeStarted, textBlock, invokeSucceeded]),
      );

      await events.next();
      await events.return(undefined);

      expect(releaseInvoke).toHaveBeenCalledOnce();
      expect(finishInvoke).not.toHaveBeenCalled();
    });
  });
});
