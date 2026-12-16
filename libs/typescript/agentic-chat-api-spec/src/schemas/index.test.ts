import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { agentEventSchemas, apiEventSchemas, fetchSchema } from './index.ts';
import { registerEventSchema, registerSchema } from '../schema-register.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('./events/index.ts', () => ({
  ORDERED_EVENTS: ['FirstEvent', 'SecondEvent'],
}));

// Stops the real schema modules registering, so these tests only see
// their own schemas.
vi.mock('./all.ts', () => ({}));

describe('fetchSchema', () => {
  it('returns the schema of a name for a version', () => {
    const newer = registerSchema('Fetched', z.number(), {
      apiVersions: [versions.newer],
    });
    registerSchema('Fetched', z.string(), { apiVersions: [versions.older] });

    expect(fetchSchema('Fetched', versions.newer)).toBe(newer);
  });

  it('throws for a name not registered for the version', () => {
    registerSchema('NotInOlder', z.string(), { apiVersions: [versions.newer] });

    expect(() => fetchSchema('NotInOlder', versions.older)).toThrow(
      'No schema registered',
    );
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
      new Map([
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
      new Map([
        ['SharedEvent', sharedEvent],
        ['ApiEvent', apiEvent],
      ]),
    );
  });
});
