import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { registerEventSchema, registerSchema } from '../schema-register.ts';
import type { ApiVersion } from '../api-versions.ts';
import { versions } from '../test-utils/api-versions.ts';
import { buildExportSchema } from './schemas.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('../schemas/all.ts', () => ({}));

// The older version is retired, so isn't exported. ChangedEvent changes in
// the newer version and is reused by the newest, which adds AddedEvent.
// SharedEvent and Shared are the same in every version, and Unrelated isn't
// an event's.
const Shared = registerSchema('Shared', z.object({ text: z.string() }));
registerSchema('Unrelated', z.object({ other: z.string() }));
registerEventSchema('ChangedEvent', z.object({ shared: Shared }), {
  apiVersions: [versions.older],
});
registerEventSchema(
  'ChangedEvent',
  z.object({ shared: Shared, extra: z.string() }),
  { apiVersions: [versions.newer, versions.newest] },
);
registerEventSchema('SharedEvent', z.object({ shared: Shared }));
registerEventSchema('AddedEvent', z.object({ shared: Shared }), {
  apiVersions: [versions.newest],
});

describe('buildExportSchema', () => {
  it('defines the schemas its events reach that the version introduced', () => {
    const jsonSchema = buildExportSchema(versions.newest);

    expect(Object.keys(jsonSchema.$defs ?? {})).toEqual(['AddedEvent']);
  });

  it("defines those an unsupported version introduced, as it isn't exported", () => {
    const jsonSchema = buildExportSchema(versions.newer);

    expect(jsonSchema.anyOf).toEqual([
      { $ref: '#/$defs/ChangedEvent' },
      { $ref: '#/$defs/SharedEvent' },
    ]);
    expect(new Set(Object.keys(jsonSchema.$defs ?? {}))).toEqual(
      new Set(['ChangedEvent', 'SharedEvent', 'Shared']),
    );
    expect(jsonSchema.$defs?.Shared).not.toHaveProperty('$schema');
  });

  it('refers to the version that introduced each of the rest', () => {
    const jsonSchema = buildExportSchema(versions.newest);

    expect(jsonSchema.anyOf).toEqual([
      { $ref: 'v2.json#/$defs/ChangedEvent' },
      { $ref: 'v2.json#/$defs/SharedEvent' },
      { $ref: '#/$defs/AddedEvent' },
    ]);
    expect(jsonSchema.$defs?.AddedEvent).toMatchObject({
      properties: { shared: { $ref: 'v2.json#/$defs/Shared' } },
    });
  });

  it('throws for a version with no schemas registered', () => {
    expect(() => buildExportSchema(4 as ApiVersion)).toThrow(
      'No schemas registered for 4',
    );
  });
});
