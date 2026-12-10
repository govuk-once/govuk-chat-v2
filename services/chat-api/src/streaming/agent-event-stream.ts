import {
  EventType,
  type BaseEvent,
  type CustomEvent,
  type RunErrorEvent,
  type RunStartedEvent,
} from '@ag-ui/core';
import { ActivitySnapshotEventSchema } from '@ag-ui/core/schemas';
import { EventEncoder } from '@ag-ui/encoder';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import type { z } from 'zod';
import { logger } from '../logging/logger.ts';
import type { TurnIds } from '../persistence/turns.ts';
import { GuardrailTriggeredSchema } from '../schemas/guardrail-triggered.ts';
import { OutOfScopeSchema } from '../schemas/out-of-scope.ts';

const encoder = new EventEncoder();

// Only these of the agent's events, and of its activities, reach the client
// or storage. Others, such as RAW and TOOL_CALL_RESULT, can carry the
// guardrail's trace or a tool's full result. Keep both in sync with
// BROADCAST_EVENTS in the agent's agent_events.py: the agent already sends
// only these, so anything else is dropped and logged.
const RELAYED_EVENT_TYPES: ReadonlySet<EventType> = new Set([
  EventType.RUN_STARTED,
  EventType.RUN_FINISHED,
  EventType.RUN_ERROR,
  EventType.TEXT_MESSAGE_START,
  EventType.TEXT_MESSAGE_CONTENT,
  EventType.TEXT_MESSAGE_END,
]);

// The content each relayed activity type carries.
const RELAYED_ACTIVITIES: ReadonlyMap<string, z.ZodType> = new Map<
  string,
  z.ZodType
>([
  ['guardrailTriggered', GuardrailTriggeredSchema],
  ['outOfScope', OutOfScopeSchema],
]);

type RelayedEvent = BaseEvent & { threadId?: string };

function isRelayed(event: BaseEvent): boolean {
  return event.type === EventType.ACTIVITY_SNAPSHOT
    ? isRelayedActivity(event)
    : RELAYED_EVENT_TYPES.has(event.type);
}

// An activity of a type we relay but can't read throws, so the run fails
// rather than, for a guardrailTriggered, storing the message the guardrail
// blocked.
function isRelayedActivity(event: BaseEvent): boolean {
  const contentSchema =
    typeof event.activityType === 'string' &&
    RELAYED_ACTIVITIES.get(event.activityType);
  if (!contentSchema) {
    return false;
  }
  contentSchema.parse(ActivitySnapshotEventSchema.parse(event).content);
  return true;
}

export interface RelayAgentEventStreamParameters {
  source: AsyncIterable<Uint8Array>;
  userThreadId: string;
  systemThreadId: string;
  runId: string;
  onRunFinished: () => Promise<TurnIds>;
  onRunFailed: () => Promise<void>;
  onEvent?: (event: RelayedEvent) => void;
}

function turnIdsEvent(turnIds: TurnIds): CustomEvent {
  return { type: EventType.CUSTOM, name: 'turnIds', value: turnIds };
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
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  const logContext = { systemThreadId, userThreadId, runId };
  const textDecoder = new TextDecoder('utf-8');
  const parsedEvents: RelayedEvent[] = [];
  const parser = createParser({
    onEvent: (message: EventSourceMessage) => {
      const event = JSON.parse(message.data) as RelayedEvent;
      if (isRelayed(event)) {
        parsedEvents.push(event);
      } else {
        logger.warn('Dropped an event the agent should not have sent', {
          eventType: event.type,
          activityType: event.activityType,
          ...logContext,
        });
      }
    },
  });

  const errorEvent: RunErrorEvent = {
    type: EventType.RUN_ERROR,
    message: 'Agent invocation error',
  };

  async function reportRunFailed(): Promise<void> {
    isOutcomeReported = true;
    try {
      await onRunFailed();
    } catch (error) {
      logger.error('Reporting a failed run failed', {
        error,
        ...logContext,
      });
    }
  }

  // The 200 has already gone by the time this runs, so middy can't turn an
  // error into a response. All streaming code should follow this approach:
  // catch its own errors, report them as a RUN_ERROR and clean up (here,
  // reporting the run as failed) itself, rather than rethrow.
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
          const turnIds = await onRunFinished();
          isOutcomeReported = true;
          yield encoder.encodeSSE(turnIdsEvent(turnIds));
        }
        if (event.type === EventType.RUN_ERROR) {
          await reportRunFailed();
        }
        onEvent?.(event);
        yield encoder.encodeSSE(event);
      }
    }
  } catch (error) {
    logger.error('Agent event stream relay failed', { error, ...logContext });

    await reportRunFailed();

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
      await reportRunFailed();
    }
  }
}
