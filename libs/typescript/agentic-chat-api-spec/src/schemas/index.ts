import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { registeredSchemas } from '../schema-register.ts';

export function fetchSchema(name: string, apiVersion: ApiVersion): z.ZodType {
  const schema = registeredSchemas.get(apiVersion)?.get(name);
  if (!schema) {
    throw new Error(`No schema registered: ${name} for ${apiVersion}`);
  }
  return schema;
}
