import {
  EventType,
  type BaseEvent,
  type RunErrorEvent,
  type RunStartedEvent,
} from '@ag-ui/core';
import { EventEncoder } from '@ag-ui/encoder';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import { logger } from '../logging/logger.ts';
import {
  guardrailTriggeredEvent,
  guardrailTriggeredIn,
  type GuardrailTriggered,
} from './guardrail-triggered.ts';

const encoder = new EventEncoder();

// The agent already sends only these, and its guardrailTriggered event. The
// API checks again, because others, such as RAW and TOOL_CALL_RESULT, can
// carry the guardrail's trace or a tool's full result, so they must never
// reach the client or storage.
//
// Keep this in sync with BROADCAST_EVENTS in the agent's
// src/agentic_answers_agent/agent_events.py. An event the agent sends that
// isn't here is dropped and logged. The tests relay the agent's example of
// each event it sends, from its contract/broadcast-event-examples.json.
const RELAYED_EVENT_TYPES: ReadonlySet<EventType> = new Set([
  EventType.RUN_STARTED,
  EventType.RUN_FINISHED,
  EventType.RUN_ERROR,
  EventType.TEXT_MESSAGE_START,
  EventType.TEXT_MESSAGE_CONTENT,
  EventType.TEXT_MESSAGE_END,
]);

type RelayedEvent = BaseEvent & { threadId?: string };

export interface RelayAgentEventStreamParameters {
  source: AsyncIterable<Uint8Array>;
  userThreadId: string;
  systemThreadId: string;
  runId: string;
  onRunFinished: (
    guardrailTriggered: GuardrailTriggered | undefined,
  ) => Promise<void>;
  onRunFailed: () => Promise<void>;
  onEvent?: (event: RelayedEvent) => void;
}

export async function* relayAgentEventStream({
  source,
  userThreadId,
  systemThreadId,
  runId,
  onRunFinished,
  onRunFailed,
  onEvent,
}: RelayAgentEventStreamParameters): AsyncGenerator<string> {
  let isRunStarted = false;
  let isOutcomeReported = false;
  let guardrailTriggered: GuardrailTriggered | undefined;
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  const logContext = { systemThreadId, userThreadId, runId };
  const textDecoder = new TextDecoder('utf-8');
  const parsedEvents: RelayedEvent[] = [];
  const parser = createParser({
    onEvent: (message: EventSourceMessage) => {
      const event = JSON.parse(message.data) as RelayedEvent;
      const eventGuardrailTriggered = guardrailTriggeredIn(event);
      guardrailTriggered ??= eventGuardrailTriggered;
      if (eventGuardrailTriggered) {
        // Rebuilt from the fields the API has checked, so nothing else the
        // agent adds to the event reaches the client.
        parsedEvents.push(guardrailTriggeredEvent(eventGuardrailTriggered));
      } else if (RELAYED_EVENT_TYPES.has(event.type)) {
        parsedEvents.push(event);
      } else {
        logger.warn('Dropped an event the agent should not have sent', {
          eventType: event.type,
          ...logContext,
        });
      }
    },
  });

  const errorEvent: RunErrorEvent = {
    type: EventType.RUN_ERROR,
    message: 'Agent invocation error',
  };

  async function releaseThread(): Promise<void> {
    isOutcomeReported = true;
    try {
      await onRunFailed();
    } catch (error) {
      logger.error('Releasing the thread after a failed run failed', {
        error,
        ...logContext,
      });
    }
  }

  // The 200 has already gone by the time this runs, so middy can't turn an
  // error into a response. All streaming code should follow this approach:
  // catch its own errors, report them as a RUN_ERROR and clean up (here,
  // releasing the thread) itself, rather than rethrow.
  try {
    for await (const chunk of source) {
      parser.feed(textDecoder.decode(chunk, { stream: true }));

      const completedEvents = [...parsedEvents];
      parsedEvents.length = 0;
      for (const event of completedEvents) {
        if (event.type === EventType.RUN_STARTED) {
          isRunStarted = true;
        }
        if ('threadId' in event) {
          event.threadId = userThreadId;
        }
        if (event.type === EventType.RUN_FINISHED) {
          await onRunFinished(guardrailTriggered);
          isOutcomeReported = true;
        }
        if (event.type === EventType.RUN_ERROR) {
          await releaseThread();
        }
        onEvent?.(event);
        yield encoder.encodeSSE(event);
      }
    }
  } catch (error) {
    logger.error('Agent event stream relay failed', { error, ...logContext });

    await releaseThread();

    if (!isRunStarted) {
      const startEvent: RunStartedEvent = {
        type: EventType.RUN_STARTED,
        threadId: userThreadId,
        runId,
      };
      yield encoder.encodeSSE(startEvent);
    }

    yield encoder.encodeSSE(errorEvent);
  } finally {
    if (!isOutcomeReported) {
      await releaseThread();
    }
  }
}
