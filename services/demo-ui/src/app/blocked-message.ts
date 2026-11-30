import type { ThreadMessage } from '@assistant-ui/react';
import { z } from 'zod';

const GuardrailTriggeredSchema = z.object({
  messageIds: z.array(z.string()),
  content: z.string(),
});

export type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;

export function guardrailTriggeredIn(
  value: unknown,
): GuardrailTriggered | undefined {
  const guardrailTriggered = GuardrailTriggeredSchema.safeParse(value);
  return guardrailTriggered.success ? guardrailTriggered.data : undefined;
}

// The Chat API stores a run's messages as one, under the last one's id, so
// this leaves the thread as a reload would show it.
export function withBlockedMessage(
  messages: readonly ThreadMessage[],
  { messageIds, content }: GuardrailTriggered,
): ThreadMessage[] {
  const storedMessageId = messageIds.at(-1);
  return messages
    .filter(
      (message) =>
        message.id === storedMessageId || !messageIds.includes(message.id),
    )
    .map((message) =>
      message.id === storedMessageId && message.role === 'assistant'
        ? { ...message, content: [{ type: 'text', text: content }] }
        : message,
    );
}
