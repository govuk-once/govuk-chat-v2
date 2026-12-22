import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
// Loads every schema module, so that anything using these lookups finds
// every schema registered.
import './all.ts';
import { ORDERED_EVENTS } from './events/index.ts';
import type { EventsByVersion, SchemasByName } from './registered.generated.ts';
import {
  type EventEmitter,
  registeredEvents,
  registeredSchemas,
} from '../schema-register.ts';

/**
The name of a registered schema.

@example
```ts
// Only accepts the names of registered schemas.
function documentedSchema(name: SchemaName) {
  return getSchema(name, apiVersion);
}
```
*/
export type SchemaName = keyof SchemasByName;

// The versions a schema is registered for.
type VersionOf<Name extends SchemaName> = keyof SchemasByName[Name] &
  ApiVersion;

/**
The Zod schema registered with a name for a version, as getSchema returns it.
Given several versions with different schemas, it's a schema of any of them.

@example
```ts
// A function that takes the schema.
function documentSchema(schema: SchemaOf<'Conversation'>) {
  // …
}

// For one version, rather than any.
type ConversationSchema = SchemaOf<'Conversation', typeof V1>;
```
*/
export type SchemaOf<
  Name extends SchemaName,
  Version extends VersionOf<Name> = VersionOf<Name>,
> = OneSchema<SchemasByName[Name][Version]>;

// What the schema registered with a name accepts, such as a response body
// to build.
export type SchemaInput<
  Name extends SchemaName,
  Version extends VersionOf<Name> = VersionOf<Name>,
> = z.input<SchemaOf<Name, Version>>;

// What the schema registered with a name gives once parsed, with any
// defaults filled in.
export type SchemaOutput<
  Name extends SchemaName,
  Version extends VersionOf<Name> = VersionOf<Name>,
> = z.output<SchemaOf<Name, Version>>;

// An event the agent sends, once parsed.
export type AgentEvent<Version extends ApiVersion = ApiVersion> = z.output<
  EventsByVersion[Version]['agent']
>;

// An event the API sends a client, as it's built.
export type ApiEvent<Version extends ApiVersion = ApiVersion> = z.input<
  EventsByVersion[Version]['api']
>;

// Calling parse on a union of schema types types the result from only the
// first, so several are combined into one.
type OneSchema<S> =
  IsUnion<S> extends true ? z.ZodType<z.output<S>, z.input<S>> : S;

type IsUnion<T, All = T> = T extends unknown
  ? [All] extends [T]
    ? false
    : true
  : never;

export function getSchema<
  const Name extends SchemaName,
  Version extends VersionOf<Name>,
>(name: Name, apiVersion: Version): SchemaOf<Name, Version> {
  const schema = registeredSchemas.get(apiVersion)?.get(name);
  if (!schema) {
    throw new Error(`No schema registered: ${name} for ${apiVersion}`);
  }
  return schema as SchemaOf<Name, Version>;
}

export function agentEventSchemas(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemas(apiVersion, { emittedBy: 'agent' });
}

export function apiEventSchemas(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemas(apiVersion, { emittedBy: 'api' });
}

function eventSchemas(
  apiVersion: ApiVersion,
  { emittedBy }: { emittedBy: EventEmitter },
): Map<string, z.ZodObject> {
  const events = registeredEvents.get(apiVersion) ?? new Map();
  return new Map(
    [...events]
      .filter(([, event]) => event.emittedBy.includes(emittedBy))
      .toSorted(([a], [b]) => eventPosition(a) - eventPosition(b))
      .map(([name, { schema }]) => [name, schema]),
  );
}

function eventPosition(name: string): number {
  const position = ORDERED_EVENTS.indexOf(name);
  return position === -1 ? ORDERED_EVENTS.length : position;
}
