import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { buildSchemaTypesSource } from './source.ts';
import { registerEventSchema, registerSchema } from '../schema-register.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

// Stops the real schema modules registering, so these tests only see
// their own schemas.
vi.mock('../schemas/all.ts', () => ({}));

const Shared = registerSchema('Shared', z.string());
const OlderThing = registerSchema('Thing', z.string(), {
  apiVersions: [versions.older],
});
const NewerThing = registerSchema('Thing', z.number(), {
  apiVersions: [versions.newer, versions.newest],
});
const AgentEvent = registerEventSchema('AgentEvent', z.object({}), {
  emittedBy: ['agent'],
});
const ApiEvent = registerEventSchema('ApiEvent', z.object({}), {
  emittedBy: ['api'],
  apiVersions: [versions.newest],
});

const schemaExports = { Shared, OlderThing, NewerThing, AgentEvent, ApiEvent };

describe('buildSchemaTypesSource', () => {
  it("names each version's schema by its export", () => {
    expect(buildSchemaTypesSource(schemaExports)).toContain(
      'Thing: { 1: typeof schemas.OlderThing; 2: typeof schemas.NewerThing; 3: typeof schemas.NewerThing };',
    );
  });

  it("lists each version's events by emitter", () => {
    expect(buildSchemaTypesSource(schemaExports)).toContain(
      'agent: typeof schemas.AgentEvent;\n    api: never;',
    );
  });

  it("throws for a schema schemas/all.ts doesn't export", () => {
    const { Shared: _, ...withoutShared } = schemaExports;

    expect(() => buildSchemaTypesSource(withoutShared)).toThrow(
      "Schema Shared isn't exported",
    );
  });
});
