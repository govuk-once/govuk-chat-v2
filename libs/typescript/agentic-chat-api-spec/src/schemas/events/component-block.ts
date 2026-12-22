import dedent from 'dedent';
import { z } from 'zod';

import { ComponentBlock } from '../blocks.ts';

const exampleBlockId = '2d4e6f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f';

const exampleBlock = {
  id: exampleBlockId,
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

export const ComponentBlockStartedEvent = z
  .object({
    type: z.literal('componentBlockStartedEvent'),
    blockId: z.uuid(),
    componentBlockType: z.enum(
      ComponentBlock.options.map(
        (option) => option.shape.componentBlockType.value,
      ),
    ),
  })
  .meta({
    id: 'ComponentBlockStartedEvent',
    description: dedent`
      A component block has started streaming. Its \`componentBlockType\`
      says which component it is, before the data arrives as snapshots. A
      client can use it to start rendering the component, such as with a
      loading state.
    `,
    examples: [
      {
        type: 'componentBlockStartedEvent',
        blockId: exampleBlockId,
        componentBlockType: 'sourcesSummary',
      },
    ],
  });

export const ComponentBlockSnapshotEvent = z
  .object({
    type: z.literal('componentBlockSnapshotEvent'),
    blockId: z.uuid(),
    data: z.record(z.string(), z.unknown()).meta({
      description: dedent`
        The block's data so far, replacing any earlier snapshot. It may be
        incomplete, so it isn't checked against the block's schema.
      `,
    }),
  })
  .meta({
    id: 'ComponentBlockSnapshotEvent',
    description: "A streamed component block's data so far.",
    examples: [
      {
        type: 'componentBlockSnapshotEvent',
        blockId: exampleBlockId,
        data: {
          sources: [
            { url: 'https://www.gov.uk/carers-allowance', title: 'Car' },
          ],
        },
      },
    ],
  });

export const ComponentBlockEndedEvent = z
  .object({
    type: z.literal('componentBlockEndedEvent'),
    blockId: z.uuid(),
    block: ComponentBlock,
  })
  .meta({
    id: 'ComponentBlockEndedEvent',
    description: dedent`
      A streamed component block is complete, carrying the whole, valid
      block. A client can use it to end any loading state.
    `,
    examples: [
      {
        type: 'componentBlockEndedEvent',
        blockId: exampleBlockId,
        block: exampleBlock,
      },
    ],
  });

export const ComponentBlockEvent = z
  .object({
    type: z.literal('componentBlockEvent'),
    block: ComponentBlock,
  })
  .meta({
    id: 'ComponentBlockEvent',
    description: 'A whole component block, sent at once rather than streamed.',
    examples: [{ type: 'componentBlockEvent', block: exampleBlock }],
  });
