import dedent from 'dedent';
import { z } from 'zod';

import { registerEventSchema } from '../../schema-register.ts';
import {
  INVOKE_STARTED_EVENT,
  INVOKE_SUCCEEDED_EVENT,
  INVOKE_FAILED_EVENT,
  eventType,
} from './index.ts';
import { exampleInvokeId } from '../examples.ts';
import { TextContent } from '../text.ts';

export const InvokeStartedEvent = registerEventSchema(
  INVOKE_STARTED_EVENT,
  z
    .object({
      type: z.literal(eventType(INVOKE_STARTED_EVENT)),
      invokeId: z
        .string()
        .min(1)
        .meta({
          description: dedent`
            The agent's id for the invocation, in whatever format the agent
            gives it.
          `,
        }),
    })
    .meta({
      description: "The agent has been invoked with the user's message.",
      examples: [
        {
          type: 'invokeStartedEvent',
          invokeId: exampleInvokeId,
        },
      ],
    }),
);

export const InvokeSucceededEvent = registerEventSchema(
  INVOKE_SUCCEEDED_EVENT,
  z.object({ type: z.literal(eventType(INVOKE_SUCCEEDED_EVENT)) }).meta({
    description: "The agent's invocation succeeded.",
    examples: [{ type: 'invokeSucceededEvent' }],
  }),
);

export const InvokeFailedEvent = registerEventSchema(
  INVOKE_FAILED_EVENT,
  z
    .object({
      type: z.literal(eventType(INVOKE_FAILED_EVENT)),
      reason: z
        .string()
        .optional()
        .meta({
          description: dedent`
            Why the invocation failed, for debugging rather than for clients to
            act on.
          `,
        }),
      content: TextContent.optional().meta({
        description: 'Content to render to the user about the failure.',
      }),
    })
    .meta({
      description: 'The agent invocation failed and user needs informing.',
      examples: [
        {
          type: 'invokeFailedEvent',
          reason: 'Agent timed out',
          content: {
            type: 'textContent',
            text: 'Sorry, something went wrong. Try sending your message again.',
            format: 'plain',
          },
        },
      ],
    }),
);
