import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { apiVersionSchemas, fetchSchema } from './index.ts';
import { registerSchema } from '../schema-register.ts';

// Typed as ApiVersion, which the real versions define, so the helpers accept
// these stand-ins.
const versions = vi.hoisted(() => ({
  older: '2000-01-01' as ApiVersion,
  newer: '2000-02-01' as ApiVersion,
}));

vi.mock('../api-versions.ts', () => ({
  SUPPORTED_API_VERSIONS: [
    { version: versions.older, status: 'old', summary: 'Older version' },
    { version: versions.newer, status: 'new', summary: 'Newer version' },
  ],
}));

// Stops the real schema modules registering, so these tests only see
// their own schemas.
vi.mock('./all.ts', () => ({}));

describe('apiVersionSchemas', () => {
  it('returns the schemas used in a version, by name', () => {
    const older = registerSchema('ListedOlder', z.string(), [versions.older]);
    registerSchema('ListedNewer', z.string(), [versions.newer]);

    const schemas = apiVersionSchemas(versions.older);

    expect(schemas.ListedOlder).toBe(older);
    expect(schemas).not.toHaveProperty('ListedNewer');
  });
});

describe('fetchSchema', () => {
  it('returns the schema of a name for a version', () => {
    const newer = registerSchema('Fetched', z.number(), [versions.newer]);
    registerSchema('Fetched', z.string(), [versions.older]);

    expect(fetchSchema('Fetched', versions.newer)).toBe(newer);
  });

  it('throws for a name not registered for the version', () => {
    registerSchema('NotInOlder', z.string(), [versions.newer]);

    expect(() => fetchSchema('NotInOlder', versions.older)).toThrow(
      'No schema registered',
    );
  });
});
