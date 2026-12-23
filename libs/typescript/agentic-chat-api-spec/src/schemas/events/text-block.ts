import dedent from 'dedent';
import { z } from 'zod';

import { registerEventSchema } from '../../schema-register.ts';
import {
  TEXT_BLOCK_STARTED_EVENT,
  TEXT_BLOCK_DELTA_EVENT,
  TEXT_BLOCK_ENDED_EVENT,
  TEXT_BLOCK_EVENT,
  eventType,
} from './index.ts';
import { TextBlock } from '../blocks.ts';
import { exampleTextBlockId } from '../examples.ts';
import { TextContent } from '../text.ts';

export const TextBlockStartedEvent = registerEventSchema(
  TEXT_BLOCK_STARTED_EVENT,
  z
    .object({
      type: z.literal(eventType(TEXT_BLOCK_STARTED_EVENT)),
      blockId: z.uuid(),
      format: TextContent.shape.format,
    })
    .meta({
      description: dedent`
        A text block has started streaming, in the format given. Its text
        follows as deltas.
      `,
      examples: [
        {
          type: 'textBlockStartedEvent',
          blockId: exampleTextBlockId,
          format: 'markdown',
        },
      ],
    }),
);

export const TextBlockDeltaEvent = registerEventSchema(
  TEXT_BLOCK_DELTA_EVENT,
  z
    .object({
      type: z.literal(eventType(TEXT_BLOCK_DELTA_EVENT)),
      blockId: z.uuid(),
      // Future fields may be needed if we want to specify metadata or
      // annotations for citations.
      delta: z.string().min(1).meta({
        description: "Text to add to the end of the block's text.",
      }),
    })
    .meta({
      description: "More of a streamed text block's text.",
      examples: [
        {
          type: 'textBlockDeltaEvent',
          blockId: exampleTextBlockId,
          delta: 'You can claim ',
        },
      ],
    }),
);

export const TextBlockEndedEvent = registerEventSchema(
  TEXT_BLOCK_ENDED_EVENT,
  z
    .object({
      type: z.literal(eventType(TEXT_BLOCK_ENDED_EVENT)),
      blockId: z.uuid(),
    })
    .meta({
      description: dedent`
        A streamed text block is complete. A client can use it to finish
        rendering the block, such as to announce it to screen readers.
      `,
      examples: [{ type: 'textBlockEndedEvent', blockId: exampleTextBlockId }],
    }),
);

export const TextBlockEvent = registerEventSchema(
  TEXT_BLOCK_EVENT,
  z
    .object({
      type: z.literal(eventType(TEXT_BLOCK_EVENT)),
      block: TextBlock,
    })
    .meta({
      description: 'A whole text block, sent at once rather than streamed.',
      examples: [
        {
          type: 'textBlockEvent',
          block: {
            id: exampleTextBlockId,
            type: 'textBlock',
            content: {
              type: 'textContent',
              text: 'You can claim **Carer’s Allowance** if you care for someone at least 35 hours a week.',
              format: 'markdown',
            },
          },
        },
      ],
    }),
);
