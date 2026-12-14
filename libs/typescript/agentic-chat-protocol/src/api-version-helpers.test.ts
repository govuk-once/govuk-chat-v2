import { describe, expect, it, vi } from 'vitest';

import {
  fetchSupportedApiVersion,
  identifyRequestedApiVersion,
  isSupportedApiVersion,
  UnsupportedApiVersionError,
} from './api-version-helpers.ts';

const versions = vi.hoisted(() => ({
  older: { version: '2000-01-01', status: 'old', summary: 'Older version' },
  newer: { version: '2000-02-01', status: 'new', summary: 'Newer version' },
}));

vi.mock('./api-versions.ts', () => ({
  SUPPORTED_API_VERSIONS: [versions.older, versions.newer],
  DEFAULT_API_VERSION: versions.older.version,
}));

describe('isSupportedApiVersion', () => {
  it('is true for a supported version', () => {
    expect(isSupportedApiVersion(versions.newer.version)).toBe(true);
  });

  it('is false for a version that is not supported', () => {
    expect(isSupportedApiVersion('1999-01-01')).toBe(false);
  });
});

describe('identifyRequestedApiVersion', () => {
  it.each([undefined, ''])(
    'returns the default version when %j is requested',
    (requested) => {
      expect(identifyRequestedApiVersion(requested)).toBe(
        versions.older.version,
      );
    },
  );

  it('returns a requested version that is supported', () => {
    expect(identifyRequestedApiVersion(versions.newer.version)).toBe(
      versions.newer.version,
    );
  });

  it('throws for a requested version that is not supported', () => {
    expect(() => identifyRequestedApiVersion('1999-01-01')).toThrow(
      UnsupportedApiVersionError,
    );
  });
});

describe('fetchSupportedApiVersion', () => {
  it('returns the supported version that matches', () => {
    expect(fetchSupportedApiVersion(versions.newer.version)).toEqual(
      versions.newer,
    );
  });

  it('throws for a version that is not supported', () => {
    expect(() => fetchSupportedApiVersion('1999-01-01')).toThrow(
      UnsupportedApiVersionError,
    );
  });
});
