import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { supportedApiVersions } from '../api-version-helpers.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';

const [outputDirectory] = process.argv.slice(2);
if (!outputDirectory) {
  throw new Error('No output directory provided');
}

writeFileSync(
  path.join(outputDirectory, 'metadata.json'),
  JSON.stringify({
    default: DEFAULT_API_VERSION,
    versions: supportedApiVersions(),
  }),
);
