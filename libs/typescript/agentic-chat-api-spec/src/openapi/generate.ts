import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';

import { Document } from 'yaml';

import { allApiVersions, apiVersionStatus } from '../api-version-helpers.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { buildOpenApiDocument } from './document.ts';

const outputDirectory = new URL('../../openapi/', import.meta.url);
// Cleared first, so a version's document goes once it's retired.
rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

const header = [
  ' This is an auto-generated file - DO NOT EDIT BY HAND!',
  ' The main source file for this is src/openapi/document.ts',
  ' Regenerate it with scripts/generate-openapi-specs.sh',
].join('\n');

const documentedVersions = allApiVersions().filter(
  (apiVersion) => apiVersionStatus(apiVersion) !== 'retired',
);

for (const apiVersion of documentedVersions) {
  const document = new Document(buildOpenApiDocument(apiVersion), {
    aliasDuplicateObjects: false,
  });
  document.commentBefore = header;
  writeFileSync(
    new URL(`v${apiVersion}.yaml`, outputDirectory),
    document.toString({ lineWidth: 0 }),
  );
}

symlinkSync(
  `v${DEFAULT_API_VERSION}.yaml`,
  new URL('default.yaml', outputDirectory),
);
