import { describe, expect, it, vi } from 'vitest';

import {
  allApiVersions,
  apiVersionRange,
  apiVersionStatus,
  apiVersionSummary,
  parseApiVersion,
  supportedApiVersion,
  supportedApiVersions,
} from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';
import { versions } from './test-utils/api-versions.ts';

vi.mock('./api-versions.ts', () => import('./test-utils/api-versions.ts'));

describe('parseApiVersion', () => {
  it.each(['2', 'v2'])('returns the version for %j', (value) => {
    expect(parseApiVersion(value)).toBe(versions.newer);
  });

  it.each(['99', 'v99', 'version2', '2.0', ''])(
    'returns undefined for %j',
    (value) => {
      expect(parseApiVersion(value)).toBeUndefined();
    },
  );
});

describe('supportedApiVersion', () => {
  it.each(['3', 'v3'])('returns the supported version for %j', (value) => {
    expect(supportedApiVersion(value)).toBe(versions.newest);
  });

  it.each(['1', '99', 'version3'])('throws for %j', (value) => {
    expect(() => supportedApiVersion(value)).toThrow(RangeError);
  });
});

describe('supportedApiVersions', () => {
  it('returns the versions with a supported status, oldest to newest', () => {
    expect(supportedApiVersions()).toEqual([versions.newer, versions.newest]);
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

describe('apiVersionStatus', () => {
  it("returns the version's status", () => {
    expect(apiVersionStatus(versions.newest)).toBe('experimental');
  });

  it('throws for an unknown version', () => {
    expect(() => apiVersionStatus(99 as ApiVersion)).toThrow(RangeError);
  });
});

describe('apiVersionSummary', () => {
  it("returns the version's summary", () => {
    expect(apiVersionSummary(versions.newest)).toBe('Newest version');
  });
});

describe('apiVersionRange', () => {
  const { older, newer, newest } = versions;
  const unsupported = 99 as ApiVersion;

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
      expect(() => apiVersionRange(range)).toThrow(RangeError);
    },
  );

  it('throws when first is later than last', () => {
    expect(() => apiVersionRange({ first: newest, last: older })).toThrow(
      RangeError,
    );
  });
});
