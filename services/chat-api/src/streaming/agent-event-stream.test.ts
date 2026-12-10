import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EventType,
  type BaseEvent,
  type CustomEvent,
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
import type { TurnIds } from '../persistence/turns.ts';
import { relayAgentEventStream } from './agent-event-stream.ts';

const USER_THREAD_ID = crypto.randomUUID();
const SYSTEM_THREAD_ID = crypto.randomUUID();
const RUN_ID = crypto.randomUUID();

const TURN_IDS = {
  userTurnId: crypto.randomUUID(),
  assistantTurnId: crypto.randomUUID(),
};
const TURN_IDS_EVENT: CustomEvent = {
  type: EventType.CUSTOM,
  name: 'turnIds',
  value: TURN_IDS,
};

const onRunFinished = vi.fn<() => Promise<TurnIds>>();
const onRunFailed = vi.fn<() => Promise<void>>();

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
  onRunFinished.mockResolvedValue(TURN_IDS);
  onRunFailed.mockResolvedValue();
});

describe('relayAgentEventStream', () => {
  it('relays the event stream with run events carrying the client thread id, and the turn ids just before RUN_FINISHED', async () => {
    const sseStream = relayAgentEventStream(
      relayParameters(aguiEventStream(eventsForThread(SYSTEM_THREAD_ID))),
    );

    const expected = eventsForThread(USER_THREAD_ID);
    expect(await collectStreamText(sseStream)).toBe(
      [...expected.slice(0, -1), TURN_IDS_EVENT, ...expected.slice(-1)]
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

  it('passes on only activities of allowlisted types', async () => {
    const guardrailTriggered: BaseEvent = {
      type: EventType.ACTIVITY_SNAPSHOT,
      messageId: 'activity-1',
      activityType: 'guardrailTriggered',
      content: { blocked: 'user', content: 'Blocked' },
    };
    const events: BaseEvent[] = [
      guardrailTriggered,
      {
        type: EventType.ACTIVITY_SNAPSHOT,
        messageId: 'activity-2',
        activityType: 'somethingElse',
        content: {},
      },
    ];

    const sseStream = relayAgentEventStream(
      relayParameters(aguiEventStream(events)),
    );

    expect(await collectStreamText(sseStream)).toBe(
      encoder.encode(guardrailTriggered),
    );
  });

  it.each([
    {
      problem: 'content it cannot read',
      unreadableGuardrailTriggered: {
        type: EventType.ACTIVITY_SNAPSHOT,
        messageId: 'activity-1',
        activityType: 'guardrailTriggered',
        content: { blocked: 'everyone', content: 'Blocked' },
      },
    },
    {
      problem: 'no message id',
      unreadableGuardrailTriggered: {
        type: EventType.ACTIVITY_SNAPSHOT,
        activityType: 'guardrailTriggered',
        content: { blocked: 'user', content: 'Blocked' },
      },
    },
  ])(
    'ends the stream with RUN_ERROR and reports the run as failed when a relayed activity has $problem',
    async ({ unreadableGuardrailTriggered }) => {
      const runStartedEvent: RunStartedEvent = {
        type: EventType.RUN_STARTED,
        threadId: SYSTEM_THREAD_ID,
        runId: RUN_ID,
      };

      const sseStream = relayAgentEventStream(
        relayParameters(
          aguiEventStream([runStartedEvent, unreadableGuardrailTriggered]),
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
      expect(onRunFailed).toHaveBeenCalled();
      expect(onRunFinished).not.toHaveBeenCalled();
    },
  );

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

  it('ends the stream with RUN_ERROR and reports the run as failed when an event is not valid JSON', async () => {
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
      return TURN_IDS;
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

    expect(relayed).toEqual(['other', 'recorded', 'other', 'finished']);
    expect(onRunFailed).not.toHaveBeenCalled();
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

  it('reports the run as failed without recording it when the agent reports a run error', async () => {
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

  it('reports the run as failed when the stream ends without a run outcome', async () => {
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

  it('relays the stream even when reporting the run as failed fails', async () => {
    const logError = vi.spyOn(logger, 'error');
    onRunFailed.mockRejectedValue(new Error('Release failed'));

    const sseStream = relayAgentEventStream(
      relayParameters(createFailingStream()),
    );

    expect(await collectStreamText(sseStream)).toContain('RUN_ERROR');
    expect(logError).toHaveBeenCalledWith(
      'Reporting a failed run failed',
      expect.objectContaining({ error: new Error('Release failed') }),
    );
  });
});
