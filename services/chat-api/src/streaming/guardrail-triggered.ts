import { EventType, type BaseEvent } from '@ag-ui/core';
import { z } from 'zod';

const GuardrailTriggeredSchema = z.object({
  blocked: z.enum(['user', 'assistant']),
  messageIds: z.array(z.string()),
  content: z.string(),
});

export type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;

const GuardrailTriggeredEventSchema = z.object({
  type: z.literal(EventType.CUSTOM),
  name: z.literal('guardrailTriggered'),
  value: z.unknown(),
});

// A guardrailTriggered event the API can't read throws, so the run fails
// rather than storing an answer the guardrail may have blocked.
export function guardrailTriggeredIn(
  event: BaseEvent,
): GuardrailTriggered | undefined {
  const guardrailTriggeredEvent =
    GuardrailTriggeredEventSchema.safeParse(event);
  return guardrailTriggeredEvent.success
    ? GuardrailTriggeredSchema.parse(guardrailTriggeredEvent.data.value)
    : undefined;
}
