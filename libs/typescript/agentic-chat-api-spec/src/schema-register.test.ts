import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { registerSchema } from './schema-register.ts';
import { versions } from './test-utils/api-versions.ts';

vi.mock('./api-versions.ts', () => import('./test-utils/api-versions.ts'));

describe('registerSchema', () => {
  it('returns the schema with its name as its id', () => {
    const schema = z.string().meta({ description: 'Kept' });

    expect(registerSchema('Identified', schema).meta()).toEqual({
      id: 'Identified',
      description: 'Kept',
    });
  });

  it('returns a schema that already has an id unchanged', () => {
    const schema = z.string().meta({ id: 'AlreadyIdentified' });

    expect(registerSchema('Renamed', schema)).toBe(schema);
  });

  it('throws for a name OpenAPI does not allow', () => {
    expect(() => registerSchema('Not allowed', z.string())).toThrow(
      'Invalid schema name',
    );
  });

  it('registers the schema for every version by default', () => {
    registerSchema('EveryVersion', z.string());

    expect(() =>
      registerSchema('EveryVersion', z.string(), {
        apiVersions: [versions.newest],
      }),
    ).toThrow('Schema already registered');
  });

  it('allows the same name for different versions', () => {
    registerSchema('Versioned', z.string(), { apiVersions: [versions.older] });

    expect(() =>
      registerSchema('Versioned', z.number(), {
        apiVersions: [versions.newer],
      }),
    ).not.toThrow();
  });

  it('throws for a name already registered for one of the versions', () => {
    registerSchema('Duplicate', z.string(), { apiVersions: [versions.newer] });

    expect(() =>
      registerSchema('Duplicate', z.number(), {
        apiVersions: [versions.older, versions.newer],
      }),
    ).toThrow('Schema already registered');
  });

  it('registers none of the versions when one is already taken', () => {
    registerSchema('PartlyTaken', z.string(), {
      apiVersions: [versions.newer],
    });
    expect(() => registerSchema('PartlyTaken', z.number())).toThrow();

    expect(() =>
      registerSchema('PartlyTaken', z.number(), {
        apiVersions: [versions.older],
      }),
    ).not.toThrow();
  });
});
