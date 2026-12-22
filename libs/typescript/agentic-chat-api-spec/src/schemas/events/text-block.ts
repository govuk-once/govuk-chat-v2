import dedent from 'dedent';
import { z } from 'zod';

import { TextBlock } from '../blocks.ts';
import { TextContent } from '../text.ts';

const exampleBlockId = '6b1f2c3d-4e5a-4b6c-8d7e-9f0a1b2c3d4e';

export const TextBlockStartedEvent = z
  .object({
    type: z.literal('textBlockStartedEvent'),
    blockId: z.uuid(),
    format: TextContent.shape.format,
  })
  .meta({
    id: 'TextBlockStartedEvent',
    description: dedent`
      A text block has started streaming, in the format given. Its text
      follows as deltas.
    `,
    examples: [
      {
        type: 'textBlockStartedEvent',
        blockId: exampleBlockId,
        format: 'markdown',
      },
    ],
  });

export const TextBlockDeltaEvent = z
  .object({
    type: z.literal('textBlockDeltaEvent'),
    blockId: z.uuid(),
    // Future fields may be needed if we want to specify metadata or
    // annotations for citations.
    delta: z.string().min(1).meta({
      description: "Text to add to the end of the block's text.",
    }),
  })
  .meta({
    id: 'TextBlockDeltaEvent',
    description: "More of a streamed text block's text.",
    examples: [
      {
        type: 'textBlockDeltaEvent',
        blockId: exampleBlockId,
        delta: 'You can claim ',
      },
    ],
  });

export const TextBlockEndedEvent = z
  .object({
    type: z.literal('textBlockEndedEvent'),
    blockId: z.uuid(),
  })
  .meta({
    id: 'TextBlockEndedEvent',
    description: dedent`
      A streamed text block is complete. A client can use it to finish
      rendering the block, such as to announce it to screen readers.
    `,
    examples: [{ type: 'textBlockEndedEvent', blockId: exampleBlockId }],
  });

export const TextBlockEvent = z
  .object({
    type: z.literal('textBlockEvent'),
    block: TextBlock,
  })
  .meta({
    id: 'TextBlockEvent',
    description: 'A whole text block, sent at once rather than streamed.',
    examples: [
      {
        type: 'textBlockEvent',
        block: {
          id: exampleBlockId,
          type: 'textBlock',
          content: {
            type: 'textContent',
            text: 'You can claim **Carer’s Allowance** if you care for someone at least 35 hours a week.',
            format: 'markdown',
          },
        },
      },
    ],
  });
