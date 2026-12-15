import type { z } from 'zod';

import { allApiVersions } from '../api-version-helpers.ts';
import type { ApiVersion } from '../api-versions.ts';

// Names are used as OpenAPI component names, which must match this.
// https://spec.openapis.org/oas/v3.1.0#components-object
const SCHEMA_NAME_PATTERN = /^[\w.-]+$/;

// Each version of a schema shares its name, so names are only unique
// within a version.
const schemasByName = new Map<string, Map<ApiVersion, z.ZodType>>();

export const registeredSchemas: ReadonlyMap<
  string,
  ReadonlyMap<ApiVersion, z.ZodType>
> = schemasByName;

export function registerSchema<S extends z.ZodType>(
  name: string,
  schema: S,
  apiVersions: ApiVersion[] = allApiVersions(),
): S {
  if (!SCHEMA_NAME_PATTERN.test(name)) {
    throw new Error(`Invalid schema name: ${name}`);
  }
  const versionedSchemas = schemasByName.get(name) ?? new Map();
  const taken = apiVersions.find((version) => versionedSchemas.has(version));
  if (taken) {
    throw new Error(`Schema already registered: ${name} for ${taken}`);
  }
  const identifiedSchema = withId(schema, name);
  for (const version of apiVersions) {
    versionedSchemas.set(version, identifiedSchema);
  }
  schemasByName.set(name, versionedSchemas);
  return identifiedSchema;
}

// zod-openapi makes a schema with an id a component of that name, and refers
// to it by $ref. One that already has an id keeps it.
function withId<S extends z.ZodType>(schema: S, id: string): S {
  return schema.meta()?.id === undefined ? schema.meta({ id }) : schema;
}
