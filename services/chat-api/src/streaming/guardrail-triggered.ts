import { EventType, type BaseEvent, type CustomEvent } from '@ag-ui/core';
import { z } from 'zod';
import { GUARDRAIL_BLOCKED } from '../schemas/guardrail-blocked.ts';

const GuardrailTriggeredSchema = z.object({
  blocked: z.enum(GUARDRAIL_BLOCKED),
  content: z.string(),
});

export type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;

const GuardrailTriggeredEventSchema = z.object({
  type: z.literal(EventType.CUSTOM),
  name: z.literal('guardrailTriggered'),
  value: z.unknown(),
});

// A guardrailTriggered event the API can't read throws, so the run fails
// rather than storing an assistant message the guardrail may have blocked.
export function guardrailTriggeredIn(
  event: BaseEvent,
): GuardrailTriggered | undefined {
  const guardrailTriggeredEvent =
    GuardrailTriggeredEventSchema.safeParse(event);
  return guardrailTriggeredEvent.success
    ? GuardrailTriggeredSchema.parse(guardrailTriggeredEvent.data.value)
    : undefined;
}

export function guardrailTriggeredEvent({
  blocked,
  content,
}: GuardrailTriggered): CustomEvent {
  return {
    type: EventType.CUSTOM,
    name: 'guardrailTriggered',
    value: { blocked, content },
  };
}
