import { writeFileSync } from 'node:fs';
import { buildOpenApiYaml, OPENAPI_YAML_PATH } from './document.ts';

writeFileSync(OPENAPI_YAML_PATH, await buildOpenApiYaml());
