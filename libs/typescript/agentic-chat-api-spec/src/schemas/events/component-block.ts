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

export const ComponentBlockStartedEvent = registerEventSchema(
  COMPONENT_BLOCK_STARTED_EVENT,
  z
    .strictObject({
      type: z.literal(eventType(COMPONENT_BLOCK_STARTED_EVENT)),
      blockId: z.uuid(),
      componentBlockType: z.enum(
        ComponentBlock.options.map(
          (option) => option.shape.componentBlockType.value,
        ),
      ),
    })
    .meta({
      examples: [
        {
          type: 'componentBlockStartedEvent',
          blockId: exampleBlockId,
          componentBlockType: 'sourcesSummary',
        },
      ],
    }),
);

export const ComponentBlockSnapshotEvent = registerEventSchema(
  COMPONENT_BLOCK_SNAPSHOT_EVENT,
  z
    .strictObject({
      type: z.literal(eventType(COMPONENT_BLOCK_SNAPSHOT_EVENT)),
      blockId: z.uuid(),
      data: z.record(z.string(), z.unknown()).meta({
        description: dedent`
          The block's data so far, replacing any earlier snapshot. It may be
          incomplete, so it isn't checked against the block's schema
        `,
      }),
    })
    .meta({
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
    }),
);

export const ComponentBlockEndedEvent = registerEventSchema(
  COMPONENT_BLOCK_ENDED_EVENT,
  z
    .strictObject({
      type: z.literal(eventType(COMPONENT_BLOCK_ENDED_EVENT)),
      blockId: z.uuid(),
      block: ComponentBlock,
    })
    .meta({
      examples: [
        {
          type: 'componentBlockEndedEvent',
          blockId: exampleBlockId,
          block: exampleBlock,
        },
      ],
    }),
);

export const ComponentBlockEvent = registerEventSchema(
  COMPONENT_BLOCK_EVENT,
  z
    .strictObject({
      type: z.literal(eventType(COMPONENT_BLOCK_EVENT)),
      block: ComponentBlock,
    })
    .meta({
      description: 'A whole component block, sent at once rather than streamed',
      examples: [{ type: 'componentBlockEvent', block: exampleBlock }],
    }),
);
