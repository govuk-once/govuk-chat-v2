import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { z } from 'zod';

import {
  agentEventSchemas,
  apiEventSchemas,
  getSchema,
  type SchemaName,
  type SchemaOf,
} from './index.ts';
import type { Conversation } from './conversations.ts';
import type { ApiVersionHeaders } from './parameters.ts';
import type { ApiVersion } from '../api-versions.ts';
import { registerEventSchema, registerSchema } from '../schema-register.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('./events/index.ts', () => ({
  ORDERED_EVENTS: ['FirstEvent', 'SecondEvent'],
}));

// Stops the real schema modules registering, so these tests only see
// their own schemas.
vi.mock('./all.ts', () => ({}));

describe('getSchema', () => {
  it('returns the schema of a name for a version', () => {
    const newer = registerSchema('Requested', z.number(), {
      apiVersions: [versions.newer],
    });
    registerSchema('Requested', z.string(), { apiVersions: [versions.older] });

    expect(getSchema('Requested' as SchemaName, versions.newer)).toBe(newer);
  });

  it('throws for a name not registered for the version', () => {
    registerSchema('NotInOlder', z.string(), { apiVersions: [versions.newer] });

    expect(() => getSchema('NotInOlder' as SchemaName, versions.older)).toThrow(
      'No schema registered',
    );
  });
});

// Checked by the type checker. They use the real schemas, as the types only
// know the schemas all.ts exports, so schemas registered in a test can't be
// looked up by type.
describe('getSchema types', () => {
  it('types the schema registered with a name', () => {
    expectTypeOf(getSchema<'Conversation', ApiVersion>).returns.toEqualTypeOf<
      typeof Conversation
    >();
  });

  it('only accepts the name of a registered schema', () => {
    // @ts-expect-error a name that isn't registered
    expectTypeOf<SchemaOf<'Conversaton'>>();
  });

  it('combines several schemas of a name into one', () => {
    type Header = (typeof ApiVersionHeaders)[number];

    expectTypeOf<SchemaOf<'ApiVersionHeader'>>().toEqualTypeOf<
      z.ZodType<z.output<Header>, z.input<Header>>
    >();
  });
});

const sharedEvent = registerEventSchema('SharedEvent', z.object({}));
const agentEvent = registerEventSchema('AgentEvent', z.object({}), {
  emittedBy: ['agent'],
});
const apiEvent = registerEventSchema('ApiEvent', z.object({}), {
  emittedBy: ['api'],
});

describe('agentEventSchemas', () => {
  it('lists the events the agent emits', () => {
    expect(agentEventSchemas(versions.older)).toEqual(
      new Map<string, z.ZodObject>([
        ['SharedEvent', sharedEvent],
        ['AgentEvent', agentEvent],
      ]),
    );
  });

  it('lists events in the order given, with any not listed after', () => {
    const apiVersions = [versions.newer];
    registerEventSchema('UnlistedEvent', z.object({}), { apiVersions });
    registerEventSchema('SecondEvent', z.object({}), { apiVersions });
    registerEventSchema('FirstEvent', z.object({}), { apiVersions });

    expect(agentEventSchemas(versions.newer).keys().toArray()).toEqual([
      'FirstEvent',
      'SecondEvent',
      'SharedEvent',
      'AgentEvent',
      'UnlistedEvent',
    ]);
  });
});

describe('apiEventSchemas', () => {
  it('lists the events the API emits', () => {
    expect(apiEventSchemas(versions.older)).toEqual(
      new Map<string, z.ZodObject>([
        ['SharedEvent', sharedEvent],
        ['ApiEvent', apiEvent],
      ]),
    );
  });
});
