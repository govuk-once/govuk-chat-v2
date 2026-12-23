import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';

import { Document } from 'yaml';

import { allApiVersions } from '../api-version-helpers.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { buildOpenApiDocument } from './document.ts';

const outputDirectory = new URL('../../openapi/', import.meta.url);
mkdirSync(outputDirectory, { recursive: true });

const header = [
  ' This is an auto-generated file - DO NOT EDIT BY HAND!',
  ' The main source file for this is src/openapi/document.ts',
  ' Regenerate it with scripts/generate-openapi-specs.sh',
].join('\n');

for (const apiVersion of allApiVersions()) {
  const document = new Document(buildOpenApiDocument(apiVersion), {
    aliasDuplicateObjects: false,
  });
  document.commentBefore = header;
  writeFileSync(
    new URL(`v${apiVersion}.yaml`, outputDirectory),
    document.toString({ lineWidth: 0 }),
  );
}

const defaultDocument = new URL('default.yaml', outputDirectory);
rmSync(defaultDocument, { force: true });
symlinkSync(`v${DEFAULT_API_VERSION}.yaml`, defaultDocument);
