import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

export const TextContent = registerSchema(
  'TextContent',
  z
    .object({
      type: z.literal('textContent'),
      text: z.string(),
      format: z.enum(['markdown', 'plain']).meta({
        description: 'Instruction for how a client should render this text.',
      }),
    })
    .meta({ description: 'Text to render, in the format given.' }),
);
