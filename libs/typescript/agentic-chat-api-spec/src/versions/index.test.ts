import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';

import { V1 } from '../api-versions.ts';
import { Conversation } from '../schemas/conversations.ts';
import { eventSchemas, getSchema, type SchemaOf } from './index.ts';

describe('getSchema', () => {
  it('returns the schema of a name for a version', () => {
    expect(getSchema('Conversation', V1)).toBe(Conversation);
  });

  it('types the schema of a name', () => {
    expectTypeOf(getSchema('Conversation', V1)).toEqualTypeOf<
      typeof Conversation
    >();
  });

  it('only accepts the name of a schema', () => {
    // @ts-expect-error a name that isn't a schema's
    expectTypeOf<SchemaOf<'Conversaton'>>();
  });
});

describe('eventSchemas', () => {
  it('flattens a nested union of events', () => {
    const a = z.object({ type: z.literal('a') });
    const b = z.object({ type: z.literal('b'), subtype: z.literal('b') });
    const c = z.object({ type: z.literal('b'), subtype: z.literal('c') });

    expect(
      eventSchemas(
        z.discriminatedUnion('type', [
          a,
          z.discriminatedUnion('subtype', [b, c]),
        ]),
      ),
    ).toEqual([a, b, c]);
  });
});
