import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { allApiVersions } from '../api-version-helpers.ts';
import { schemasForExport } from './schemas.ts';

const [outputDirectory] = process.argv.slice(2);
if (!outputDirectory) {
  throw new Error('No output directory provided');
}

for (const apiVersion of allApiVersions()) {
  writeFileSync(
    path.join(outputDirectory, `${apiVersion}.json`),
    JSON.stringify(schemasForExport(apiVersion)),
  );
}
