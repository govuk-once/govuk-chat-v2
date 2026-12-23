import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { supportedApiVersions } from '../api-version-helpers.ts';
import { buildExportSchema, schemaFileName } from './schemas.ts';

const [outputDirectory] = process.argv.slice(2);
if (!outputDirectory) {
  throw new Error('No output directory provided');
}

// Apart from metadata.json, so a generator can take the directory as its
// schemas.
const schemasDirectory = path.join(outputDirectory, 'schemas');
mkdirSync(schemasDirectory, { recursive: true });
for (const apiVersion of supportedApiVersions()) {
  writeFileSync(
    path.join(schemasDirectory, schemaFileName(apiVersion)),
    JSON.stringify(buildExportSchema(apiVersion)),
  );
}
