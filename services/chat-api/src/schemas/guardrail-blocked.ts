export const GUARDRAIL_BLOCKED = ['user', 'assistant'] as const;

export type GuardrailBlocked = (typeof GUARDRAIL_BLOCKED)[number];
