import dedent from 'dedent';
import { z } from 'zod';

import { registerEventSchema } from '../../schema-register.ts';
import {
  COMPONENT_BLOCK_STARTED_EVENT,
  COMPONENT_BLOCK_SNAPSHOT_EVENT,
  COMPONENT_BLOCK_ENDED_EVENT,
  COMPONENT_BLOCK_EVENT,
  eventType,
} from './index.ts';
import { ComponentBlock } from '../blocks.ts';
import { exampleComponentBlockId } from '../examples.ts';

const exampleBlock = {
  id: exampleComponentBlockId,
  type: 'componentBlock',
  componentBlockType: 'sourcesSummary',
  data: {
    sources: [
      {
        url: 'https://www.gov.uk/carers-allowance',
        title: 'Carer’s Allowance',
      },
    ],
  },
};

export const ComponentBlockStartedEvent = registerEventSchema(
  COMPONENT_BLOCK_STARTED_EVENT,
  z
    .object({
      type: z.literal(eventType(COMPONENT_BLOCK_STARTED_EVENT)),
      blockId: z.uuid(),
      componentBlockType: z.enum(
        ComponentBlock.options.map(
          (option) => option.shape.componentBlockType.value,
        ),
      ),
    })
    .meta({
      description: dedent`
        A component block has started streaming. Its \`componentBlockType\`
        says which component it is, before the data arrives as snapshots. A
        client can use it to start rendering the component, such as with a
        loading state.
      `,
      examples: [
        {
          type: 'componentBlockStartedEvent',
          blockId: exampleComponentBlockId,
          componentBlockType: 'sourcesSummary',
        },
      ],
    }),
);

export const ComponentBlockSnapshotEvent = registerEventSchema(
  COMPONENT_BLOCK_SNAPSHOT_EVENT,
  z
    .object({
      type: z.literal(eventType(COMPONENT_BLOCK_SNAPSHOT_EVENT)),
      blockId: z.uuid(),
      data: z.record(z.string(), z.unknown()).meta({
        description: dedent`
          The block's data so far, replacing any earlier snapshot. It may be
          incomplete, so it isn't checked against the block's schema.
        `,
      }),
    })
    .meta({
      description: "A streamed component block's data so far.",
      examples: [
        {
          type: 'componentBlockSnapshotEvent',
          blockId: exampleComponentBlockId,
          data: {
            sources: [
              { url: 'https://www.gov.uk/carers-allowance', title: 'Car' },
            ],
          },
        },
      ],
    }),
);

export const ComponentBlockEndedEvent = registerEventSchema(
  COMPONENT_BLOCK_ENDED_EVENT,
  z
    .object({
      type: z.literal(eventType(COMPONENT_BLOCK_ENDED_EVENT)),
      blockId: z.uuid(),
      block: ComponentBlock,
    })
    .meta({
      description: dedent`
        A streamed component block is complete, carrying the whole, valid
        block. A client can use it to end any loading state.
      `,
      examples: [
        {
          type: 'componentBlockEndedEvent',
          blockId: exampleComponentBlockId,
          block: exampleBlock,
        },
      ],
    }),
);

export const ComponentBlockEvent = registerEventSchema(
  COMPONENT_BLOCK_EVENT,
  z
    .object({
      type: z.literal(eventType(COMPONENT_BLOCK_EVENT)),
      block: ComponentBlock,
    })
    .meta({
      description:
        'A whole component block, sent at once rather than streamed.',
      examples: [{ type: 'componentBlockEvent', block: exampleBlock }],
    }),
);
