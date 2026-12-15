import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from './api-versions.ts';
import { registerSchema } from './schema-register.ts';

// Typed as ApiVersion, which the real versions define, so the helpers accept
// these stand-ins.
const versions = vi.hoisted(() => ({
  older: '2000-01-01' as ApiVersion,
  newer: '2000-02-01' as ApiVersion,
}));

vi.mock('./api-versions.ts', () => ({
  SUPPORTED_API_VERSIONS: [
    { version: versions.older, status: 'old', summary: 'Older version' },
    { version: versions.newer, status: 'new', summary: 'Newer version' },
  ],
}));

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
      registerSchema('EveryVersion', z.string(), [versions.older]),
    ).toThrow('Schema already registered');
  });

  it('allows the same name for different versions', () => {
    registerSchema('Versioned', z.string(), [versions.older]);

    expect(() =>
      registerSchema('Versioned', z.number(), [versions.newer]),
    ).not.toThrow();
  });

  it('throws for a name already registered for one of the versions', () => {
    registerSchema('Duplicate', z.string(), [versions.newer]);

    expect(() =>
      registerSchema('Duplicate', z.number(), [versions.older, versions.newer]),
    ).toThrow('Schema already registered');
  });

  it('registers none of the versions when one is already taken', () => {
    registerSchema('PartlyTaken', z.string(), [versions.newer]);
    expect(() => registerSchema('PartlyTaken', z.number())).toThrow();

    expect(() =>
      registerSchema('PartlyTaken', z.number(), [versions.older]),
    ).not.toThrow();
  });
});
