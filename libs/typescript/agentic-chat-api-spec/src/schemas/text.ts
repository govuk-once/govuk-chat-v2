import { z } from 'zod';

export const TextContent = z
    .object({
      type: z.literal('textContent'),
      text: z.string(),
      format: z.enum(['markdown', 'plain']).meta({
        description: 'Instruction for how a client should render this text.',
      }),
    })
    .meta({
      id: 'TextContent',
      description: 'Text to render, in the format given.',
    });
