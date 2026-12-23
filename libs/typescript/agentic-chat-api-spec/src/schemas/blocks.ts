import { pointerGet, type ReadonlyJson } from '@hyperjump/json-pointer';
import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';
import { JsonPointer } from './json-pointer.ts';
import { TextContent } from './text.ts';

// Not registered, as it's never used on its own: each block extends it
// with its own type.
const BlockBase = z.object({ id: z.uuid(), type: z.string() });

export type BlockBase = z.infer<typeof BlockBase>;

export const TextBlock = registerSchema(
  'TextBlock',
  BlockBase.extend({
    type: z.literal('textBlock'),
    content: TextContent,
  }).meta({
    description: dedent`
      Text to render in the format its content gives, such as Markdown. It
      holds what the end user types and what the assistant writes.
    `,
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
        on.
      `,
    }),
  }).meta({
    description: dedent`
      Text in place of a block from a newer API version than the client's,
      made from its \`fallbackContent\`. This happens when a conversation is
      read on an older client than it was written on, such as after switching
      device. A block without \`fallbackContent\` is left out instead.
    `,
  }),
);

// TODO: remove once each example component has been reviewed for use.
const EXAMPLE_COMPONENT_NOTE =
  '**Example only:** this component and its data need review before use.';

// Not registered, as there's no generic component: each kind's name tells a
// client what to render. Each extends this with its own componentBlockType
// and data.
const ComponentBlockBase = BlockBase.extend({
  type: z.literal('componentBlock'),
  componentBlockType: z.string(),
  data: z.unknown(),
  fallbackContent: z
    .discriminatedUnion('type', [TextContent, JsonPointer])
    .optional()
    .meta({
      description: dedent`
        The component as text, for a client that can't render it, or a JSON
        Pointer to text elsewhere in the block, read with the block as the root
        document.
        The API also makes it into a fallback block for a client on an older
        API version. Without it, those clients show nothing for the block.
      `,
    }),
}).check((payload) => {
  const { fallbackContent } = payload.value;

  if (
    fallbackContent?.type === 'jsonPointer' &&
    !pointsToText(payload.value, fallbackContent.pointer)
  ) {
    payload.issues.push({
      code: 'custom',
      message:
        'Must resolve to a TextContent object, relative to the object it is defined in',
      input: fallbackContent.pointer,
      path: ['fallbackContent', 'pointer'],
    });
  }
});

function pointsToText(block: unknown, pointer: string) {
  try {
    // The block is parsed from JSON, so it's JSON.
    const target = pointerGet(pointer, block as ReadonlyJson);
    // Only the type is checked: the target is part of the block, so the
    // block's own schema validates its shape, against the TextContent of the
    // block's API version.
    return (
      typeof target === 'object' &&
      target !== null &&
      'type' in target &&
      target.type === 'textContent'
    );
  } catch {
    // pointerGet throws for a pointer through a value that can't hold others,
    // such as a string.
    return false;
  }
}

function fixedPointerToComponentContent<const Pointer extends string>(
  // eslint-disable-next-line unicorn/no-unnecessary-parameters -- for components whose content is at another path
  pointer: Pointer,
) {
  return JsonPointer.extend({ pointer: z.literal(pointer) }).meta({
    description: dedent`
      A fixed JSON Pointer to content already in the component's data, so it
      isn't repeated. A client resolves it against the block.
    `,
  });
}

export const GuardrailNoticeComponentBlock = registerSchema(
  'GuardrailNoticeComponentBlock',
  ComponentBlockBase.safeExtend({
    componentBlockType: z.literal('guardrailNotice'),
    data: z.object({
      content: TextContent,
    }),
    fallbackContent: fixedPointerToComponentContent('/data/content'),
  }).meta({
    description: dedent`
      ${EXAMPLE_COMPONENT_NOTE}

      A notice that a guardrail blocked the end user's message or the
      assistant's.
    `,
  }),
);

export const OutOfScopeNoticeComponentBlock = registerSchema(
  'OutOfScopeNoticeComponentBlock',
  ComponentBlockBase.safeExtend({
    componentBlockType: z.literal('outOfScopeNotice'),
    data: z.object({
      content: TextContent,
    }),
    fallbackContent: fixedPointerToComponentContent('/data/content'),
  }).meta({
    description: dedent`
      ${EXAMPLE_COMPONENT_NOTE}

      A notice that the end user's message is outside what GOV.UK Chat can
      help with. It's only worth a component if it's shown differently to
      text; otherwise a text block would do.
    `,
  }),
);

export const SourcesSummaryComponentBlock = registerSchema(
  'SourcesSummaryComponentBlock',
  ComponentBlockBase.safeExtend({
    componentBlockType: z.literal('sourcesSummary'),
    data: z.object({
      sources: z
        .array(z.object({ url: z.httpUrl(), title: z.string() }))
        .min(1),
    }),
  }).meta({
    description: dedent`
      ${EXAMPLE_COMPONENT_NOTE}

      The web pages used to produce the assistant message.
    `,
  }),
);

export const ComponentBlock = registerSchema(
  'ComponentBlock',
  z
    .discriminatedUnion('componentBlockType', [
      GuardrailNoticeComponentBlock,
      OutOfScopeNoticeComponentBlock,
      SourcesSummaryComponentBlock,
    ])
    .meta({
      description: dedent`
        A block to render as a predefined UI component. \`componentBlockType\`
        says which component it is, and \`data\` gives its attributes.

        A client is expected to render every component in its API version. One
        that can't, such as while it's partway through supporting a version,
        shows the block's \`fallbackContent\` instead, or nothing if it has
        none. A client is never sent a component from a newer API version: it
        gets a fallback block in its place.
      `,
    }),
);

export const Block = registerSchema(
  'Block',
  z
    .discriminatedUnion('type', [TextBlock, ComponentBlock, FallbackBlock])
    .meta({
      description: dedent`
        A part of a message for a client to render, such as text or a UI
        component. A client renders a message's blocks in order. A message is
        stored with the blocks it was streamed as, so it renders the same way
        when it's fetched later.
      `,
    }),
);
