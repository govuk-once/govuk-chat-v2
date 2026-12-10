import { z } from 'zod';

export const GuardrailTriggeredSchema = z
  .object({
    blocked: z.enum(['user', 'assistant']),
    content: z.string(),
  })
  .strict();

export type GuardrailTriggered = z.infer<typeof GuardrailTriggeredSchema>;
