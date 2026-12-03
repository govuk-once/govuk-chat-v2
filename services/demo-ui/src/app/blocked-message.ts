import type { ThreadMessage } from '@assistant-ui/react';
import { z } from 'zod';

const GuardrailTriggeredSchema = z.object({
  content: z.string(),
});

export type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;

export function guardrailTriggeredIn(
  value: unknown,
): GuardrailTriggered | undefined {
  const guardrailTriggered = GuardrailTriggeredSchema.safeParse(value);
  return guardrailTriggered.success ? guardrailTriggered.data : undefined;
}

// A block covers every assistant message since the last user message. The
// Chat API stores them as one, under the last one's id, so this leaves the
// thread as a reload would show it.
export function withBlockedMessage(
  messages: readonly ThreadMessage[],
  { content }: GuardrailTriggered,
): ThreadMessage[] {
  const runStart =
    messages.findLastIndex((message) => message.role === 'user') + 1;
  const lastMessage = messages.slice(runStart).at(-1);
  if (lastMessage?.role !== 'assistant') {
    return [...messages];
  }
  return [
    ...messages.slice(0, runStart),
    { ...lastMessage, content: [{ type: 'text', text: content }] },
  ];
}
