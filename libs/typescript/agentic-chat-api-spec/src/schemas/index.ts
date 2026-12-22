import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
// Loads every schema module, so that anything using these lookups finds
// every schema registered.
import './all.ts';
import type * as schemaModules from './all.ts';
import { ORDERED_EVENTS } from './events/index.ts';
import {
  type EventEmitter,
  type Registration,
  registeredEvents,
  registeredSchemas,
} from '../schema-register.ts';

type Exported = (typeof schemaModules)[keyof typeof schemaModules];

type AnyRegisteredSchema = Extract<Exported, Registration>;

// Keeps each schema registered for any of the versions.
type RegisteredFor<Version extends ApiVersion, S = AnyRegisteredSchema> =
  S extends Registration<string, infer RegisteredVersion>
    ? [Version & RegisteredVersion] extends [never]
      ? never
      : S
    : never;

/**
The name of a schema registered for a version, or for any version if none is
given.

@example
```ts
// Only accepts the names of registered schemas.
function documentedSchema(name: SchemaName) {
  return getSchema(name, apiVersion);
}
```
*/
export type SchemaName<Version extends ApiVersion = ApiVersion> =
  RegisteredFor<Version> extends Registration<infer Name> ? Name : never;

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
  Version extends ApiVersion = ApiVersion,
> = OneSchema<Extract<RegisteredFor<Version>, Registration<Name>>>;

// What the schema registered with a name accepts, such as a response body
// to build.
export type SchemaInput<
  Name extends SchemaName,
  Version extends ApiVersion = ApiVersion,
> = z.input<SchemaOf<Name, Version>>;

// What the schema registered with a name gives once parsed, with any
// defaults filled in.
export type SchemaOutput<
  Name extends SchemaName,
  Version extends ApiVersion = ApiVersion,
> = z.output<SchemaOf<Name, Version>>;

// The names of the events an emitter sends in a version. Extract changes
// nothing, but tells the type checker they're names SchemaOf accepts.
type EventName<
  Emitter extends EventEmitter,
  Version extends ApiVersion = ApiVersion,
> = Extract<EmittedEventName<RegisteredFor<Version>, Emitter>, SchemaName>;

// Distributes over the schemas, to keep each event the emitter sends.
type EmittedEventName<S, Emitter extends EventEmitter> =
  S extends Registration<infer Name, ApiVersion, infer EmittedBy>
    ? Emitter extends EmittedBy
      ? Name
      : never
    : never;

// An event the agent sends, once parsed.
export type AgentEvent<Version extends ApiVersion = ApiVersion> = SchemaOutput<
  EventName<'agent', Version>,
  Version
>;

// An event the API sends a client, as it's built.
export type ApiEvent<Version extends ApiVersion = ApiVersion> = SchemaInput<
  EventName<'api', Version>,
  Version
>;

// Calling parse on a union of schema types types the result from only the
// first, so several are combined into one.
type OneSchema<S extends z.ZodType> =
  IsUnion<S> extends true ? z.ZodType<z.output<S>, z.input<S>> : S;

type IsUnion<T, All = T> = T extends unknown
  ? [All] extends [T]
    ? false
    : true
  : never;

export function getSchema<
  const Name extends SchemaName,
  Version extends ApiVersion,
>(
  name: Name & SchemaName<Version>,
  apiVersion: Version,
): SchemaOf<Name, Version> {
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
