import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { fetchSchema } from './index.ts';
import { registerSchema } from '../schema-register.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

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
