import type { ApiVersion } from '../api-versions.ts';

// Stand-ins for the real versions, for tests to mock api-versions.ts with.
// They're typed as ApiVersion, so code that takes one accepts them.
export const versions = {
  older: 1 as ApiVersion,
  newer: 2 as ApiVersion,
  newest: 3 as ApiVersion,
};

export const API_VERSIONS = [
  { version: versions.older, status: 'retired', summary: 'Older version' },
  { version: versions.newer, status: 'stable', summary: 'Newer version' },
  {
    version: versions.newest,
    status: 'experimental',
    summary: 'Newest version',
  },
];

export const DEFAULT_API_VERSION = versions.newer;

// The real versions' specs are keyed by their version, so they're still
// loaded with these mocked.
export const V1 = versions.older;
