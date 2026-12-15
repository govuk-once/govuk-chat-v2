import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
// Loads every schema module, so that anything using these lookups finds
// every schema registered.
import './all.ts';
import { registeredSchemas } from '../schema-register.ts';

export function apiVersionSchemas(
  apiVersion: ApiVersion,
): Record<string, z.ZodType> {
  return Object.fromEntries(
    [...registeredSchemas].flatMap(([name, versionedSchemas]) => {
      const schema = versionedSchemas.get(apiVersion);
      return schema ? [[name, schema]] : [];
    }),
  );
}

export function fetchSchema(name: string, apiVersion: ApiVersion): z.ZodType {
  const schema = registeredSchemas.get(name)?.get(apiVersion);
  if (!schema) {
    throw new Error(`No schema registered: ${name} for ${apiVersion}`);
  }
  return schema;
}
