import { describe, expect, it, vi } from 'vitest';
import {
  apiEventSchemas,
  DEFAULT_API_VERSION,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser } from 'eventsource-parser';
import {
  asyncChunks,
  collectStreamText,
  createFailingStream,
} from '../../test-utils/agent-stream.ts';
import type { StoredMessage } from '../persistence/invokes.ts';
import {
  relayAgentEvents,
  type RelayAgentEventsParameters,
} from './agent-event-relay.ts';

const CONVERSATION_ID = crypto.randomUUID();
const USER_MESSAGE = {
  messageId: crypto.randomUUID(),
  addedAt: '2026-12-18T12:00:00.000Z',
};
const ASSISTANT_MESSAGE_ID = crypto.randomUUID();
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

interface RelayedEvent {
  event: string | undefined;
  data: { type: string; updateType?: string; [field: string]: unknown };
}

function parseRelayedEvents(text: string): RelayedEvent[] {
  const events: RelayedEvent[] = [];
  const parser = createParser({
    onEvent: ({ event, data }) => {
      events.push({ event, data: JSON.parse(data) as RelayedEvent['data'] });
    },
  });
  parser.feed(text);
  return events;
}

async function relay(
  source: AsyncIterable<Uint8Array>,
  overrides: Partial<RelayAgentEventsParameters> = {},
) {
  const onSucceeded = vi.fn<(message: StoredMessage) => Promise<void>>();
  const onFailed = vi.fn<() => Promise<void>>();
  const text = await collectStreamText(
    relayAgentEvents({
      source,
      apiVersion: DEFAULT_API_VERSION,
      conversationId: CONVERSATION_ID,
      userMessage: USER_MESSAGE,
      assistantMessageId: ASSISTANT_MESSAGE_ID,
      onSucceeded,
      onFailed,
      logContext: {},
      ...overrides,
    }),
  );
  return { events: parseRelayedEvents(text), onSucceeded, onFailed };
}

function eventTypes(events: RelayedEvent[]): string[] {
  return events.map(({ data }) =>
    data.updateType ? `${data.type}:${data.updateType}` : data.type,
  );
}

describe('relayAgentEvents', () => {
  it("relays the agent's events with the API's updates, and stores the messages on success", async () => {
    const { events, onSucceeded, onFailed } = await relay(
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
    expect(events.at(-2)?.data).toMatchObject({
      messageId: ASSISTANT_MESSAGE_ID,
      feedbackUrl: expect.stringContaining(ASSISTANT_MESSAGE_ID),
    });
    expect(onSucceeded).toHaveBeenCalledWith({
      messageId: ASSISTANT_MESSAGE_ID,
      addedAt: events[2].data.addedAt,
      blocks: [textBlock.block],
    });
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('sends only events the API emits, each named for its type', async () => {
    const { events } = await relay(
      agentStream([invokeStarted, textBlock, invokeSucceeded]),
    );
    const schemas = apiEventSchemas(DEFAULT_API_VERSION).values().toArray();

    for (const { event, data } of events) {
      expect(event).toBe(data.type);
      expect(schemas.some((schema) => schema.safeParse(data).success)).toBe(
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

  it("relays the agent's failure and reports it", async () => {
    const invokeFailed = { type: 'invokeFailedEvent', reason: 'Timed out' };

    const { events, onSucceeded, onFailed } = await relay(
      agentStream([invokeStarted, textBlock, invokeFailed]),
    );

    expect(events.at(-1)?.data).toEqual(invokeFailed);
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onSucceeded).not.toHaveBeenCalled();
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
  ])('ends with a failure, and reports it, when %s', async (_case, source) => {
    const { events, onSucceeded, onFailed } = await relay(source);

    expect(eventTypes(events).at(0)).toBe('invokeStartedEvent');
    expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onSucceeded).not.toHaveBeenCalled();
  });

  it.each([
    ['the stream fails before the agent starts', createFailingStream()],
    ['the agent sends a block before it starts', agentStream([textBlock])],
  ])('opens the stream before its failure when %s', async (_case, source) => {
    const { events, onFailed } = await relay(source);

    expect(eventTypes(events)).toEqual([
      'invokeStartedEvent',
      'invokeFailedEvent',
    ]);
    expect(onFailed).toHaveBeenCalledOnce();
  });

  it('ends with a failure, and reports it, when storing the messages fails', async () => {
    const onFailed = vi.fn<() => Promise<void>>();
    const { events } = await relay(
      agentStream([invokeStarted, textBlock, invokeSucceeded]),
      {
        onSucceeded: () => Promise.reject(new Error('Storing failed')),
        onFailed,
      },
    );

    expect(eventTypes(events).at(-1)).toBe('invokeFailedEvent');
    expect(eventTypes(events)).not.toContain('invokeSucceededEvent');
    expect(onFailed).toHaveBeenCalledOnce();
  });

  it('reports a failure when the client stops reading', async () => {
    const onFailed = vi.fn<() => Promise<void>>();
    const relayed = relayAgentEvents({
      source: agentStream([invokeStarted, textBlock, invokeSucceeded]),
      apiVersion: DEFAULT_API_VERSION,
      conversationId: CONVERSATION_ID,
      userMessage: USER_MESSAGE,
      assistantMessageId: ASSISTANT_MESSAGE_ID,
      onSucceeded: vi.fn(),
      onFailed,
      logContext: {},
    });

    await relayed.next();
    await relayed.return(undefined);

    expect(onFailed).toHaveBeenCalledOnce();
  });
});
