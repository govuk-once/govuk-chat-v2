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

// Records a schema's name and versions on its type, and who emits it if it's
// an event, so the lookup types can find a schema's type from them. It's only
// a type: nothing sets it at runtime.
export interface Registration<
  Name extends string = string,
  Version extends ApiVersion = ApiVersion,
  EmittedBy extends EventEmitter = EventEmitter,
> {
  readonly [registration]: {
    name: Name;
    apiVersion: Version;
    emittedBy: EmittedBy;
  };
}

export function registerSchema<
  const Name extends string,
  S extends z.ZodType,
  Version extends ApiVersion = ApiVersion,
>(
  name: Name,
  schema: S,
  { apiVersions: requestedVersions }: { apiVersions?: Version[] } = {},
): S & Registration<Name, Version, never> {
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
  return identifiedSchema as S & Registration<Name, Version, never>;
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
  const EmittedBy extends EventEmitter = EventEmitter,
>(
  name: Name,
  schema: S,
  {
    apiVersions: requestedVersions,
    emittedBy,
  }: {
    apiVersions?: Version[];
    /**
    The agent emits events to the API, and the API emits them to clients
    */
    emittedBy?: [EmittedBy, ...EmittedBy[]];
  } = {},
): S & Registration<Name, Version, EmittedBy> {
  const identifiedSchema = registerSchema(name, schema, {
    apiVersions: requestedVersions,
  });
  const apiVersions = requestedVersions ?? allApiVersions();
  for (const version of apiVersions) {
    const events = eventsByVersion.get(version) ?? new Map();
    events.set(name, {
      schema: identifiedSchema,
      emittedBy: emittedBy ?? ['agent', 'api'],
    });
    eventsByVersion.set(version, events);
  }
  return identifiedSchema as S & Registration<Name, Version, EmittedBy>;
}

// zod-openapi makes a schema with an id a component of that name, and refers
// to it by $ref. One that already has an id keeps it.
function withId<S extends z.ZodType>(schema: S, id: string): S {
  return schema.meta()?.id === undefined ? schema.meta({ id }) : schema;
}
