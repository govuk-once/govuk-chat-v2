import { z } from 'zod';
import {
  RunErrorEventSchema,
  RunFinishedEventSchema,
  RunStartedEventSchema,
  TextMessageContentEventSchema,
  TextMessageEndEventSchema,
  TextMessageStartEventSchema,
} from '@ag-ui/core/schemas';

// Only these of the agent's events reach the client or storage. Others,
// such as RAW and TOOL_CALL_RESULT, can carry the guardrail's trace or a
// tool's full result.
export const RelayedEventSchema = z
  .discriminatedUnion('type', [
    // AG-UI lets an agent echo its input here, but that input is the
    // agent's, with the system thread id, so it isn't part of our contract.
    RunStartedEventSchema.omit({ input: true }).meta({
      id: 'RunStartedEvent',
    }),
    RunFinishedEventSchema.meta({ id: 'RunFinishedEvent' }),
    RunErrorEventSchema.meta({ id: 'RunErrorEvent' }),
    TextMessageStartEventSchema.meta({ id: 'TextMessageStartEvent' }),
    TextMessageContentEventSchema.meta({ id: 'TextMessageContentEvent' }),
    TextMessageEndEventSchema.meta({ id: 'TextMessageEndEvent' }),
  ])
  .meta({
    id: 'AgentEvent',
    description:
      'An AG-UI event. The API relays only these event types from the agent.',
  });

export type RelayedEvent = z.infer<typeof RelayedEventSchema>;

export const RELAYED_EVENT_TYPES: ReadonlySet<string> = new Set(
  RelayedEventSchema.options.map((option) => option.shape.type.value),
);
