import { mkdirSync, writeFileSync } from 'node:fs';

import { stringify } from 'yaml';

import { allApiVersions } from '../api-version-helpers.ts';
import { buildOpenApiDocument } from './document.ts';

const outputDirectory = new URL('../../openapi/', import.meta.url);
mkdirSync(outputDirectory, { recursive: true });

for (const apiVersion of allApiVersions()) {
  writeFileSync(
    new URL(`${apiVersion}.yaml`, outputDirectory),
    stringify(buildOpenApiDocument(apiVersion)),
  );
}
