import { writeFileSync } from 'node:fs';
import { buildOpenApiYaml } from './document.ts';

writeFileSync(
  new URL('../../openapi.yaml', import.meta.url),
  buildOpenApiYaml(),
);
