import dedent from 'dedent';
import { z } from 'zod';

import { TextContent } from '../text.ts';

export const InvokeStartedEvent = z
  .object({
    type: z.literal('invokeStartedEvent'),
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
    id: 'InvokeStartedEvent',
    description: "The agent has been invoked with the user's message.",
    examples: [
      {
        type: 'invokeStartedEvent',
        invokeId: '3f0c8a52-6d1e-4b7a-9c2f-8e5d1a7b4c90',
      },
    ],
  });

export const InvokeSucceededEvent = z
  .object({ type: z.literal('invokeSucceededEvent') })
  .meta({
    id: 'InvokeSucceededEvent',
    description: "The agent's invocation succeeded.",
    examples: [{ type: 'invokeSucceededEvent' }],
  });

export const InvokeFailedEvent = z
  .object({
    type: z.literal('invokeFailedEvent'),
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
    id: 'InvokeFailedEvent',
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
  });
