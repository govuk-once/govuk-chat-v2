import { EventType, type BaseEvent } from '@ag-ui/core';
import { z } from 'zod';
import agentBroadcastEvents from '../../../agentic-answers-agent/src/agentic_answers_agent/broadcast_events.json' with { type: 'json' };

const RelayedEventsSchema = z.array(
  z.object({ type: z.enum(EventType), name: z.string().optional() }),
);

// The agent already sends only these. The API checks again, because others,
// such as RAW and TOOL_CALL_RESULT, can carry the guardrail's trace or a
// tool's full result, so they must never reach the client or storage.
const RELAYED_EVENTS = RelayedEventsSchema.parse(agentBroadcastEvents);

export function isRelayed(event: BaseEvent): boolean {
  return RELAYED_EVENTS.some(
    ({ type, name }) =>
      type === event.type &&
      (name === undefined || ('name' in event && event.name === name)),
  );
}
