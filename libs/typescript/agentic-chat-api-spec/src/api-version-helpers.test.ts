import { describe, expect, it, vi } from 'vitest';

import {
  allApiVersions,
  apiVersionRange,
  getSupportedApiVersion,
  isSupportedApiVersion,
  resolveApiVersion,
  UnsupportedApiVersionError,
} from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';
import { SUPPORTED_API_VERSIONS, versions } from './test-utils/api-versions.ts';

vi.mock('./api-versions.ts', () => import('./test-utils/api-versions.ts'));

describe('isSupportedApiVersion', () => {
  it('is true for a supported version', () => {
    expect(isSupportedApiVersion(versions.newer)).toBe(true);
  });

  it('is false for a version that is not supported', () => {
    expect(isSupportedApiVersion('1999-01-01')).toBe(false);
  });
});

describe('resolveApiVersion', () => {
  it.each([undefined, ''])(
    'returns the default version when %j is requested',
    (requested) => {
      expect(resolveApiVersion(requested)).toBe(versions.older);
    },
  );

  it('returns a requested version that is supported', () => {
    expect(resolveApiVersion(versions.newer)).toBe(versions.newer);
  });

  it('throws for a requested version that is not supported', () => {
    expect(() => resolveApiVersion('1999-01-01')).toThrow(
      UnsupportedApiVersionError,
    );
  });
});

describe('getSupportedApiVersion', () => {
  it('returns the supported version that matches', () => {
    expect(getSupportedApiVersion(versions.newer)).toEqual(
      SUPPORTED_API_VERSIONS[1],
    );
  });

  it('throws for a version that is not supported', () => {
    expect(() => getSupportedApiVersion('1999-01-01')).toThrow(
      UnsupportedApiVersionError,
    );
  });
});

describe('allApiVersions', () => {
  it('returns every version, oldest to newest', () => {
    expect(allApiVersions()).toEqual([
      versions.older,
      versions.newer,
      versions.newest,
    ]);
  });
});

describe('apiVersionRange', () => {
  const { older, newer, newest } = versions;
  const unsupported = '1999-01-01' as ApiVersion;

  it('returns every version when neither first nor last is given', () => {
    expect(apiVersionRange({})).toEqual([older, newer, newest]);
  });

  it('returns the versions from first onwards', () => {
    expect(apiVersionRange({ first: newer })).toEqual([newer, newest]);
  });

  it('returns the versions up to last', () => {
    expect(apiVersionRange({ last: newer })).toEqual([older, newer]);
  });

  it('returns the versions from first to last', () => {
    expect(apiVersionRange({ first: older, last: newer })).toEqual([
      older,
      newer,
    ]);
  });

  it('returns one version when first and last are the same', () => {
    expect(apiVersionRange({ first: newer, last: newer })).toEqual([newer]);
  });

  it.each([{ first: unsupported }, { last: unsupported }])(
    'throws for a version that is not supported in %j',
    (range) => {
      expect(() => apiVersionRange(range)).toThrow(UnsupportedApiVersionError);
    },
  );

  it('throws when first is later than last', () => {
    expect(() => apiVersionRange({ first: newest, last: older })).toThrow(
      RangeError,
    );
  });
});
