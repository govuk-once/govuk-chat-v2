import { describe, expect, it, vi } from 'vitest';

import {
  allApiVersions,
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
