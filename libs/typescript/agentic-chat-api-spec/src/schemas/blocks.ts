import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';
import { TextContent } from './text.ts';

// Not registered, as it's never used on its own: each block extends it
// with its own type.
const BlockBase = z.strictObject({ id: z.uuid() });

export const TextBlock = registerSchema(
  'TextBlock',
  BlockBase.extend({
    type: z.literal('textBlock'),
    content: TextContent,
  }),
);

export const FallbackBlock = registerSchema(
  'FallbackBlock',
  BlockBase.extend({
    type: z.literal('fallbackBlock'),
    content: TextContent,
    reason: z.string().meta({
      description: dedent`
        Why the block was replaced, for debugging rather than for clients to act
        on
      `,
    }),
  }).meta({
    description: dedent`
      Text in place of a block that isn't suitable for the client's API
      version, made from its fallbackContent. A block without any is left out.
    `,
  }),
);

// Not registered: each kind of component block extends it with its own
// componentBlockType and data.
const ComponentBlockBase = BlockBase.extend({
  type: z.literal('componentBlock'),
  componentBlockType: z.string(),
  data: z.unknown(),
  fallbackContent: TextContent.optional().meta({
    description: dedent`
      Text for a client that can't render the componentBlockType.
      Without it, the block is left out for that client.
    `,
  }),
});

export const GuardrailNoticeComponentBlock = registerSchema(
  'GuardrailNoticeComponentBlock',
  ComponentBlockBase.extend({
    componentBlockType: z.literal('guardrailNotice'),
    data: z.strictObject({
      content: TextContent,
    }),
  }),
);

export const OutOfScopeNoticeComponentBlock = registerSchema(
  'OutOfScopeNoticeComponentBlock',
  ComponentBlockBase.extend({
    componentBlockType: z.literal('outOfScopeNotice'),
    data: z.strictObject({
      content: TextContent,
    }),
  }),
);

export const SourcesSummaryComponentBlock = registerSchema(
  'SourcesSummaryComponentBlock',
  ComponentBlockBase.extend({
    componentBlockType: z.literal('sourcesSummary'),
    data: z.strictObject({
      sources: z
        .array(z.strictObject({ url: z.url(), title: z.string() }))
        .min(1),
    }),
  }).meta({ description: 'The sources used to produce the message' }),
);

export const ComponentBlock = registerSchema(
  'ComponentBlock',
  z.discriminatedUnion('componentBlockType', [
    GuardrailNoticeComponentBlock,
    OutOfScopeNoticeComponentBlock,
    SourcesSummaryComponentBlock,
  ]),
);

export const Block = registerSchema(
  'Block',
  z.discriminatedUnion('type', [TextBlock, ComponentBlock, FallbackBlock]),
);
