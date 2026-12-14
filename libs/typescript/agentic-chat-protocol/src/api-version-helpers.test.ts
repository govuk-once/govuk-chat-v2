import { describe, expect, it, vi } from 'vitest';

import {
  allApiVersions,
  apiVersions,
  constantizeApiVersion,
  fetchSupportedApiVersion,
  identifyRequestedApiVersion,
  isSupportedApiVersion,
  oldestApiVersion,
  UnsupportedApiVersionError,
} from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';

// Typed as ApiVersion, which the real versions define, so the helpers accept
// these stand-ins.
const versions = vi.hoisted(() => ({
  older: {
    version: '2000-01-01' as ApiVersion,
    status: 'old',
    summary: 'Older version',
  },
  newer: {
    version: '2000-02-01' as ApiVersion,
    status: 'new',
    summary: 'Newer version',
  },
  newest: {
    version: '2000-03-01' as ApiVersion,
    status: 'new',
    summary: 'Newest version',
  },
}));

vi.mock('./api-versions.ts', () => ({
  SUPPORTED_API_VERSIONS: [versions.older, versions.newer, versions.newest],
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

describe('allApiVersions', () => {
  it('returns every version, oldest to newest', () => {
    expect(allApiVersions()).toEqual([
      versions.older.version,
      versions.newer.version,
      versions.newest.version,
    ]);
  });
});

describe('apiVersions', () => {
  const { older, newer, newest } = versions;
  const unsupported = '1999-01-01' as ApiVersion;

  it('returns every version when neither first nor last is given', () => {
    expect(apiVersions({})).toEqual([
      older.version,
      newer.version,
      newest.version,
    ]);
  });

  it('returns the versions from first onwards', () => {
    expect(apiVersions({ first: newer.version })).toEqual([
      newer.version,
      newest.version,
    ]);
  });

  it('returns the versions up to last', () => {
    expect(apiVersions({ last: newer.version })).toEqual([
      older.version,
      newer.version,
    ]);
  });

  it('returns the versions from first to last', () => {
    expect(apiVersions({ first: older.version, last: newer.version })).toEqual([
      older.version,
      newer.version,
    ]);
  });

  it('returns one version when first and last are the same', () => {
    expect(apiVersions({ first: newer.version, last: newer.version })).toEqual([
      newer.version,
    ]);
  });

  it.each([{ first: unsupported }, { last: unsupported }])(
    'throws for a version that is not supported in %j',
    (range) => {
      expect(() => apiVersions(range)).toThrow(UnsupportedApiVersionError);
    },
  );

  it('throws when first is later than last', () => {
    expect(() =>
      apiVersions({ first: newest.version, last: older.version }),
    ).toThrow(RangeError);
  });
});

describe('oldestApiVersion', () => {
  it('returns the oldest of the versions, whatever their order', () => {
    expect(
      oldestApiVersion([versions.newest.version, versions.newer.version]),
    ).toBe(versions.newer.version);
  });

  it('throws when none of the versions are supported', () => {
    expect(() => oldestApiVersion([])).toThrow('No supported API versions');
  });
});

describe('constantizeApiVersion', () => {
  it('writes a version as its constant name', () => {
    expect(constantizeApiVersion('2026-12-14.1' as ApiVersion)).toBe(
      'V2026_12_14_1',
    );
  });
});
