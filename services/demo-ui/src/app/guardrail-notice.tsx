import type { DataMessagePartProps, ThreadMessage } from '@assistant-ui/react';
import { z } from 'zod';

// assistant-ui turns an AG-UI activity into a data part named after its type.
export const GUARDRAIL_TRIGGERED_PART = 'agui-activity/guardrailTriggered';

const GuardrailTriggeredSchema = z.object({
  blocked: z.enum(['user', 'assistant']),
  content: z.string(),
});

type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;

const BLOCKED_LABELS: Record<GuardrailTriggered['blocked'], string> = {
  user: 'Guardrail triggered: your message was blocked',
  assistant: 'Guardrail triggered: the answer was blocked',
};

// Only a guardrailTriggered the notice can show hides the message's text, so
// the user never sees an empty message.
export function hasGuardrailTriggered(
  content: ThreadMessage['content'],
): boolean {
  return content.some(
    (part) =>
      part.type === 'data' &&
      part.name === GUARDRAIL_TRIGGERED_PART &&
      GuardrailTriggeredSchema.safeParse(part.data).success,
  );
}

export function GuardrailNotice({ data }: Pick<DataMessagePartProps, 'data'>) {
  const guardrailTriggered = GuardrailTriggeredSchema.safeParse(data);
  if (!guardrailTriggered.success) {
    return <></>;
  }
  const { blocked, content } = guardrailTriggered.data;
  return (
    <div className="guardrail-notice">
      <p className="guardrail-notice-label">{BLOCKED_LABELS[blocked]}</p>
      <p>
        <strong>{content}</strong>
      </p>
    </div>
  );
}
