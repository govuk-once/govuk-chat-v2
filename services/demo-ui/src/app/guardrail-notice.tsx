import type { DataMessagePartProps, ThreadMessage } from '@assistant-ui/react';
import { z } from 'zod';

// assistant-ui turns an AG-UI activity into a data part named after its type:
// https://github.com/assistant-ui/assistant-ui/blob/8903f15e160cabaaf8c50348cb36edee7da25bee/packages/react-ag-ui/src/runtime/adapter/run-aggregator.ts#L1047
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

export function isAssistantMessageBlocked(
  content: ThreadMessage['content'],
): boolean {
  return content.some(
    (part) =>
      part.type === 'data' &&
      part.name === GUARDRAIL_TRIGGERED_PART &&
      GuardrailTriggeredSchema.safeParse(part.data).data?.blocked ===
        'assistant',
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
      {blocked === 'assistant' && (
        <p>
          <strong>{content}</strong>
        </p>
      )}
    </div>
  );
}
