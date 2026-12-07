import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventSchemas } from '@ag-ui/core/schemas';
import { z } from 'zod';
import {
  EventType,
  type BaseEvent,
  type RunErrorEvent,
  type RunStartedEvent,
} from '@ag-ui/core';
import {
  encoder,
  aguiEventStream,
  asyncChunks,
  createFailingStream,
  collectStreamText,
} from '../test-utils/agent-stream.ts';
import { logger } from '../logging/logger.ts';
import { relayAgentEventStream } from './agent-event-stream.ts';
import type { GuardrailTriggered } from './guardrail-triggered.ts';

const USER_THREAD_ID = crypto.randomUUID();
const SYSTEM_THREAD_ID = crypto.randomUUID();
const RUN_ID = crypto.randomUUID();

const onRunFinished =
  vi.fn<
    (guardrailTriggered: GuardrailTriggered | undefined) => Promise<void>
  >();
const onRunFailed = vi.fn<() => Promise<void>>();

// The agent's examples of each event it sends, so a new one fails here if
// RELAYED_EVENT_TYPES doesn't let it through.
const AGENT_BROADCAST_EVENT_EXAMPLES = z
  .array(EventSchemas)
  .parse(
    JSON.parse(
      readFileSync(
        new URL(
          '../../../agentic-answers-agent/contract/broadcast-event-examples.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ),
  );

function eventsForThread(threadId: string): BaseEvent[] {
  return [
    { type: EventType.RUN_STARTED, threadId, runId: RUN_ID },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId: 'msg-1', delta: 'Hi' },
    { type: EventType.RUN_FINISHED, threadId, runId: RUN_ID },
  ];
}

function relayParameters(source: AsyncIterable<Uint8Array>) {
  return {
    source,
    userThreadId: USER_THREAD_ID,
    systemThreadId: SYSTEM_THREAD_ID,
    runId: RUN_ID,
    onRunFinished,
    onRunFailed,
  };
}

beforeEach(() => {
  onRunFinished.mockResolvedValue();
  onRunFailed.mockResolvedValue();
});

describe('relayAgentEventStream', () => {
  it('relays the event stream with run events carrying the client thread id', async () => {
    const sseStream = relayAgentEventStream(
      relayParameters(aguiEventStream(eventsForThread(SYSTEM_THREAD_ID))),
    );

    expect(await collectStreamText(sseStream)).toBe(
      eventsForThread(USER_THREAD_ID)
        .map((event) => encoder.encode(event))
        .join(''),
    );
  });

  it('passes on only allowlisted event types, to the client and to onEvent, and logs the types it drops', async () => {
    const logWarn = vi.spyOn(logger, 'warn');
    const textContent: BaseEvent = {
      type: EventType.TEXT_MESSAGE_CONTENT,
      messageId: 'msg-1',
      delta: 'Hi',
    };
    const events: BaseEvent[] = [
      {
        type: EventType.TOOL_CALL_START,
        toolCallId: 'tool-1',
        toolCallName: 'search_govuk_content',
      },
      textContent,
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: 'msg-2',
        toolCallId: 'tool-1',
        content: '[{"title":"Renew your passport"}]',
      },
      { type: EventType.RAW, event: { metrics: {} } },
    ];

    const onEvent = vi.fn();
    const sseStream = relayAgentEventStream({
      ...relayParameters(aguiEventStream(events)),
      onEvent,
    });

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(textContent),
    );
    expect(onEvent.mock.calls.map((call) => call[0])).toEqual([textContent]);
    expect(logWarn.mock.calls.map(([, context]) => context)).toEqual([
      expect.objectContaining({ eventType: EventType.TOOL_CALL_START }),
      expect.objectContaining({ eventType: EventType.TOOL_CALL_RESULT }),
      expect.objectContaining({ eventType: EventType.RAW }),
    ]);
  });

  it.each(
    AGENT_BROADCAST_EVENT_EXAMPLES.map((example) => ({
      example,
      label:
        example.type === EventType.CUSTOM
          ? `${example.name} ${JSON.stringify(example.value)}`
          : example.type,
    })),
  )("relays the agent's example $label event", async ({ example }) => {
    const logWarn = vi.spyOn(logger, 'warn');
    const onEvent = vi.fn();

    await collectStreamText(
      relayAgentEventStream({
        ...relayParameters(aguiEventStream([example])),
        onEvent,
      }),
    );

    expect(onEvent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: example.type }),
    );
    expect(logWarn).not.toHaveBeenCalled();
  });

  it('emits synthetic RUN_STARTED followed by RUN_ERROR when the source fails before RUN_STARTED', async () => {
    const logError = vi.spyOn(logger, 'error');
    const sseStream = relayAgentEventStream(
      relayParameters(createFailingStream()),
    );

    const expectedStartEvent: RunStartedEvent = {
      type: EventType.RUN_STARTED,
      threadId: USER_THREAD_ID,
      runId: RUN_ID,
    };
    const expectedErrorEvent: RunErrorEvent = {
      type: EventType.RUN_ERROR,
      message: 'Agent invocation error',
    };

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(expectedStartEvent) + encoder.encode(expectedErrorEvent),
    );
    expect(logError).toHaveBeenCalledWith('Agent event stream relay failed', {
      error: new Error('Stream failure'),
      systemThreadId: SYSTEM_THREAD_ID,
      userThreadId: USER_THREAD_ID,
      runId: RUN_ID,
    });
  });

  it('does not duplicate RUN_STARTED when the source fails after RUN_STARTED was already relayed', async () => {
    const logError = vi.spyOn(logger, 'error');
    const runStartedEvent: RunStartedEvent = {
      type: EventType.RUN_STARTED,
      threadId: SYSTEM_THREAD_ID,
      runId: RUN_ID,
    };

    const sseStream = relayAgentEventStream(
      relayParameters(createFailingStream([encoder.encode(runStartedEvent)])),
    );

    const expectedStartEvent: RunStartedEvent = {
      type: EventType.RUN_STARTED,
      threadId: USER_THREAD_ID,
      runId: RUN_ID,
    };
    const expectedErrorEvent: RunErrorEvent = {
      type: EventType.RUN_ERROR,
      message: 'Agent invocation error',
    };

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(expectedStartEvent) + encoder.encode(expectedErrorEvent),
    );
    expect(logError).toHaveBeenCalledWith('Agent event stream relay failed', {
      error: new Error('Stream failure'),
      systemThreadId: SYSTEM_THREAD_ID,
      userThreadId: USER_THREAD_ID,
      runId: RUN_ID,
    });
  });

  it('ends the stream with RUN_ERROR and releases the thread when an event is not valid JSON', async () => {
    const logError = vi.spyOn(logger, 'error');
    const runStartedEvent: RunStartedEvent = {
      type: EventType.RUN_STARTED,
      threadId: SYSTEM_THREAD_ID,
      runId: RUN_ID,
    };

    const sseStream = relayAgentEventStream(
      relayParameters(
        asyncChunks([encoder.encode(runStartedEvent), 'data: {not json\n\n']),
      ),
    );

    const expectedErrorEvent: RunErrorEvent = {
      type: EventType.RUN_ERROR,
      message: 'Agent invocation error',
    };
    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode({ ...runStartedEvent, threadId: USER_THREAD_ID }) +
        encoder.encode(expectedErrorEvent),
    );
    expect(logError).toHaveBeenCalledWith(
      'Agent event stream relay failed',
      expect.objectContaining({ error: expect.any(SyntaxError) }),
    );
    expect(onRunFailed).toHaveBeenCalled();
    expect(onRunFinished).not.toHaveBeenCalled();
  });

  it('records the run before relaying RUN_FINISHED', async () => {
    const relayed: string[] = [];
    onRunFinished.mockImplementation(async () => {
      relayed.push('recorded');
    });

    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          {
            type: EventType.RUN_STARTED,
            threadId: SYSTEM_THREAD_ID,
            runId: RUN_ID,
          },
          {
            type: EventType.RUN_FINISHED,
            threadId: SYSTEM_THREAD_ID,
            runId: RUN_ID,
          },
        ]),
      ),
    );

    for await (const chunk of sseStream) {
      relayed.push(chunk.includes('RUN_FINISHED') ? 'finished' : 'other');
    }

    expect(relayed).toEqual(['other', 'recorded', 'finished']);
    expect(onRunFinished).toHaveBeenCalledWith(undefined);
    expect(onRunFailed).not.toHaveBeenCalled();
  });

  const runFinished: BaseEvent = {
    type: EventType.RUN_FINISHED,
    threadId: SYSTEM_THREAD_ID,
    runId: RUN_ID,
  };

  it("relays only the checked fields of the agent's guardrailTriggered event, and records the run with it", async () => {
    const guardrailTriggered: GuardrailTriggered = {
      blocked: 'assistant',
      content: 'Message blocked',
    };
    const guardrailTriggeredEvent: BaseEvent = {
      type: EventType.CUSTOM,
      name: 'guardrailTriggered',
      value: guardrailTriggered,
    };

    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          {
            ...guardrailTriggeredEvent,
            value: { ...guardrailTriggered, trace: { topics: ['Passports'] } },
            rawEvent: { trace: {} },
          },
          runFinished,
        ]),
      ),
    );

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(guardrailTriggeredEvent) +
        encoder.encode({ ...runFinished, threadId: USER_THREAD_ID }),
    );
    expect(onRunFinished).toHaveBeenCalledWith(guardrailTriggered);
  });

  it("ends the stream with RUN_ERROR, without recording the run, when the agent's guardrailTriggered event can't be read", async () => {
    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          {
            type: EventType.CUSTOM,
            name: 'guardrailTriggered',
            value: { blocked: 'everyone' },
          },
          runFinished,
        ]),
      ),
    );

    expect(await collectStreamText(sseStream)).toContain('RUN_ERROR');
    expect(onRunFinished).not.toHaveBeenCalled();
    expect(onRunFailed).toHaveBeenCalled();
  });

  it('ends the stream with RUN_ERROR when the finished run cannot be recorded', async () => {
    onRunFinished.mockRejectedValue(new Error('Run completion was cancelled'));

    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          {
            type: EventType.RUN_STARTED,
            threadId: SYSTEM_THREAD_ID,
            runId: RUN_ID,
          },
          {
            type: EventType.RUN_FINISHED,
            threadId: SYSTEM_THREAD_ID,
            runId: RUN_ID,
          },
        ]),
      ),
    );

    const expectedStartEvent: RunStartedEvent = {
      type: EventType.RUN_STARTED,
      threadId: USER_THREAD_ID,
      runId: RUN_ID,
    };
    const expectedErrorEvent: RunErrorEvent = {
      type: EventType.RUN_ERROR,
      message: 'Agent invocation error',
    };

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(expectedStartEvent) + encoder.encode(expectedErrorEvent),
    );
    expect(onRunFailed).toHaveBeenCalled();
  });

  it('releases the thread without recording when the agent reports a run error', async () => {
    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          { type: EventType.RUN_ERROR, message: 'Agent failed' } as BaseEvent,
        ]),
      ),
    );

    await collectStreamText(sseStream);

    expect(onRunFailed).toHaveBeenCalled();
    expect(onRunFinished).not.toHaveBeenCalled();
  });

  it('releases the thread when the stream ends without a run outcome', async () => {
    const sseStream = relayAgentEventStream(
      relayParameters(
        aguiEventStream([
          {
            type: EventType.RUN_STARTED,
            threadId: SYSTEM_THREAD_ID,
            runId: RUN_ID,
          },
        ]),
      ),
    );

    await collectStreamText(sseStream);

    expect(onRunFailed).toHaveBeenCalled();
    expect(onRunFinished).not.toHaveBeenCalled();
  });

  it('relays the stream even when releasing the thread fails', async () => {
    const logError = vi.spyOn(logger, 'error');
    onRunFailed.mockRejectedValue(new Error('Release failed'));

    const sseStream = relayAgentEventStream(
      relayParameters(createFailingStream()),
    );

    expect(await collectStreamText(sseStream)).toContain('RUN_ERROR');
    expect(logError).toHaveBeenCalledWith(
      'Releasing the thread after a failed run failed',
      expect.objectContaining({ error: new Error('Release failed') }),
    );
  });
});
