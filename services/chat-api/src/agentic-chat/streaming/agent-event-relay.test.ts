import { describe, expect, it, vi } from 'vitest';
import {
  apiEventSchemas,
  DEFAULT_API_VERSION,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import {
  asyncChunks,
  createFailingStream,
} from '../../test-utils/agent-stream.ts';
import type { StoredMessage } from '../persistence/invokes.ts';
import {
  relayAgentEvents,
  type ApiEvent,
  type RelayAgentEventsParameters,
} from './agent-event-relay.ts';

const CONVERSATION_ID = crypto.randomUUID();
const USER_MESSAGE = {
  messageId: crypto.randomUUID(),
  addedAt: '2026-12-18T12:00:00.000Z',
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

async function relay(
  source: AsyncIterable<Uint8Array>,
  overrides: Partial<RelayAgentEventsParameters> = {},
) {
  const storeMessages = vi.fn<(message: StoredMessage) => Promise<void>>();
  const releaseConversation = vi.fn<() => Promise<void>>();
  const events = await Array.fromAsync(
    relayAgentEvents({
      source,
      apiVersion: DEFAULT_API_VERSION,
      conversationId: CONVERSATION_ID,
      userMessage: USER_MESSAGE,
      storeMessages,
      releaseConversation,
      logContext: {},
      ...overrides,
    }),
  );
  return { events, storeMessages, releaseConversation };
}

function eventTypes(events: ApiEvent[]): string[] {
  return events.map((event) =>
    'updateType' in event ? `${event.type}:${event.updateType}` : event.type,
  );
}

describe('relayAgentEvents', () => {
  it("relays the agent's events with the API's updates, and stores the messages on success", async () => {
    const { events, storeMessages, releaseConversation } = await relay(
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
    const [storedMessage] = storeMessages.mock.calls[0];
    expect(storedMessage.blocks).toEqual([textBlock.block]);
    expect(events).toContainEqual(
      expect.objectContaining({
        updateType: 'assistantMessage',
        messageId: storedMessage.messageId,
        addedAt: storedMessage.addedAt,
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        updateType: 'assistantMessage',
        feedbackUrl: expect.stringContaining(storedMessage.messageId),
      }),
    );
    expect(releaseConversation).not.toHaveBeenCalled();
  });

  it('sends only events the API emits', async () => {
    const { events } = await relay(
      agentStream([invokeStarted, textBlock, invokeSucceeded]),
    );
    const schemas = apiEventSchemas(DEFAULT_API_VERSION).values().toArray();

    for (const event of events) {
      expect(schemas.some((schema) => schema.safeParse(event).success)).toBe(
        true,
      );
    }
  });

  it("drops an event the agent shouldn't send", async () => {
    const { events } = await relay(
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

    const { events, storeMessages, releaseConversation } = await relay(
      agentStream([invokeStarted, textBlock, invokeFailed]),
    );

    expect(events.at(-1)).toEqual(invokeFailed);
    expect(releaseConversation).toHaveBeenCalledOnce();
    expect(storeMessages).not.toHaveBeenCalled();
  });

  it.each([
    ['the stream fails', createFailingStream([agentEventData(invokeStarted)])],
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
      const { events, storeMessages, releaseConversation } =
        await relay(source);

      expect(eventTypes(events).at(0)).toBe('invokeStartedEvent');
      expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
      expect(releaseConversation).toHaveBeenCalledOnce();
      expect(storeMessages).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['the stream fails before the agent starts', createFailingStream()],
    ['the agent sends a block before it starts', agentStream([textBlock])],
  ])('opens the stream before its failure when %s', async (_case, source) => {
    const { events, releaseConversation } = await relay(source);

    expect(eventTypes(events)).toEqual([
      'invokeStartedEvent',
      'invokeFailedEvent',
    ]);
    expect(releaseConversation).toHaveBeenCalledOnce();
  });

  it('ends with a failure, and releases the conversation, when storing the messages fails', async () => {
    const releaseConversation = vi.fn<() => Promise<void>>();
    const { events } = await relay(
      agentStream([invokeStarted, textBlock, invokeSucceeded]),
      {
        storeMessages: () => Promise.reject(new Error('Storing failed')),
        releaseConversation,
      },
    );

    expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
    expect(eventTypes(events)).not.toContain('invokeSucceededEvent');
    expect(releaseConversation).toHaveBeenCalledOnce();
  });

  it('releases the conversation when the client stops reading', async () => {
    const releaseConversation = vi.fn<() => Promise<void>>();
    const relayed = relayAgentEvents({
      source: agentStream([invokeStarted, textBlock, invokeSucceeded]),
      apiVersion: DEFAULT_API_VERSION,
      conversationId: CONVERSATION_ID,
      userMessage: USER_MESSAGE,
      storeMessages: vi.fn(),
      releaseConversation,
      logContext: {},
    });

    await relayed.next();
    await relayed.return(undefined);

    expect(releaseConversation).toHaveBeenCalledOnce();
  });
});
