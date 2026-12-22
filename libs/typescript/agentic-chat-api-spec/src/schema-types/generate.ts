import { writeFileSync } from 'node:fs';

import * as schemaModules from '../schemas/all.ts';
import { buildSchemaTypesSource } from './source.ts';

writeFileSync(
  new URL('../schemas/registered.generated.ts', import.meta.url),
  buildSchemaTypesSource(schemaModules),
);
