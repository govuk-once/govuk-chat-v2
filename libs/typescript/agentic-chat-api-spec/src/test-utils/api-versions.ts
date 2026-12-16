import type { ApiVersion } from '../api-versions.ts';

// Stand-ins for the real versions, for tests to mock api-versions.ts with.
// They're typed as ApiVersion, so code that takes one accepts them.
export const versions = {
  older: '2000-01-01' as ApiVersion,
  newer: '2000-02-01' as ApiVersion,
  newest: '2000-03-01' as ApiVersion,
};

export const SUPPORTED_API_VERSIONS = [
  { version: versions.older, status: 'old', summary: 'Older version' },
  { version: versions.newer, status: 'new', summary: 'Newer version' },
  { version: versions.newest, status: 'new', summary: 'Newest version' },
];

export const DEFAULT_API_VERSION = versions.older;
