import type { z } from 'zod';

import { allApiVersions } from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';

// Names are used as OpenAPI component names, which must match this.
// https://spec.openapis.org/oas/v3.2.0#components-object
const SCHEMA_NAME_PATTERN = /^[\w.-]+$/;

// Each version of a schema shares its name, so names are only unique
// within a version.
const schemasByVersion = new Map<ApiVersion, Map<string, z.ZodType>>();

export const registeredSchemas: ReadonlyMap<
  ApiVersion,
  ReadonlyMap<string, z.ZodType>
> = schemasByVersion;

declare const registration: unique symbol;

// Records a schema's name and versions on its type, so getSchema can find its
// type from them. It's only a type: nothing sets it at runtime.
export interface Registration<
  Name extends string = string,
  Version extends ApiVersion = ApiVersion,
> {
  readonly [registration]: { name: Name; apiVersion: Version };
}

export function registerSchema<
  const Name extends string,
  S extends z.ZodType,
  Version extends ApiVersion = ApiVersion,
>(
  name: Name,
  schema: S,
  { apiVersions: requestedVersions }: { apiVersions?: Version[] } = {},
): S & Registration<Name, Version> {
  if (!SCHEMA_NAME_PATTERN.test(name)) {
    throw new Error(`Invalid schema name: ${name}`);
  }
  const apiVersions = requestedVersions ?? allApiVersions();
  const taken = apiVersions.find((version) =>
    schemasByVersion.get(version)?.has(name),
  );
  if (taken) {
    throw new Error(`Schema already registered: ${name} for ${taken}`);
  }
  const identifiedSchema = withId(schema, name);
  for (const version of apiVersions) {
    const schemas = schemasByVersion.get(version) ?? new Map();
    schemas.set(name, identifiedSchema);
    schemasByVersion.set(version, schemas);
  }
  return identifiedSchema as S & Registration<Name, Version>;
}

export type EventEmitter = 'agent' | 'api';

interface RegisteredEvent {
  schema: z.ZodObject;
  emittedBy: readonly EventEmitter[];
}

// Events are registered as schemas too, and listed here by version, so a
// version's events can be found without knowing their names.
const eventsByVersion = new Map<ApiVersion, Map<string, RegisteredEvent>>();

export const registeredEvents: ReadonlyMap<
  ApiVersion,
  ReadonlyMap<string, RegisteredEvent>
> = eventsByVersion;

export function registerEventSchema<
  const Name extends string,
  S extends z.ZodObject,
  Version extends ApiVersion = ApiVersion,
>(
  name: Name,
  schema: S,
  {
    apiVersions: requestedVersions,
    emittedBy = ['agent', 'api'],
  }: {
    apiVersions?: Version[];
    /**
    The agent emits events to the API, and the API emits them to clients
    */
    emittedBy?: [EventEmitter, ...EventEmitter[]];
  } = {},
): S & Registration<Name, Version> {
  const identifiedSchema = registerSchema(name, schema, {
    apiVersions: requestedVersions,
  });
  const apiVersions = requestedVersions ?? allApiVersions();
  for (const version of apiVersions) {
    const events = eventsByVersion.get(version) ?? new Map();
    events.set(name, { schema: identifiedSchema, emittedBy });
    eventsByVersion.set(version, events);
  }
  return identifiedSchema;
}

// zod-openapi makes a schema with an id a component of that name, and refers
// to it by $ref. One that already has an id keeps it.
function withId<S extends z.ZodType>(schema: S, id: string): S {
  return schema.meta()?.id === undefined ? schema.meta({ id }) : schema;
}
