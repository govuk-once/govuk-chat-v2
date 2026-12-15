import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
// Loads every schema module, so that anything using these lookups finds
// every schema registered.
import './all.ts';
import { registeredSchemas } from '../schema-register.ts';

export function apiVersionSchemas(
  apiVersion: ApiVersion,
): Record<string, z.ZodType> {
  return Object.fromEntries(registeredSchemas.get(apiVersion) ?? []);
}

export function fetchSchema(name: string, apiVersion: ApiVersion): z.ZodType {
  const schema = registeredSchemas.get(apiVersion)?.get(name);
  if (!schema) {
    throw new Error(`No schema registered: ${name} for ${apiVersion}`);
  }
  return schema;
}
