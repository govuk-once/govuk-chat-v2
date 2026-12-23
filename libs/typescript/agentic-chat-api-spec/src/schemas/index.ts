import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import {
  agentEventByVersion,
  apiEventByVersion,
  schemasByVersion,
} from '../versions/all.ts';

type SchemasIn<Version extends ApiVersion> = (typeof schemasByVersion)[Version];

type AgentEventSchema<Version extends ApiVersion> =
  (typeof agentEventByVersion)[Version];

type ApiEventSchema<Version extends ApiVersion> =
  (typeof apiEventByVersion)[Version];

/**
The name of a schema in a version, or in every version if none is given.

@example
```ts
// Only accepts the names of schemas.
function documentedSchema(name: SchemaName) {
  return getSchema(name, apiVersion);
}
```
*/
export type SchemaName<Version extends ApiVersion = ApiVersion> =
  keyof SchemasIn<Version> & string;

/**
The Zod schema with a name in a version, as getSchema returns it.
Given several versions with different schemas, it's a schema of any of them.

@example
```ts
// A function that takes the schema.
function documentSchema(schema: SchemaOf<'Conversation'>) {
  // …
}

// For one version, rather than any.
type ConversationSchema = SchemaOf<'Conversation', DefaultApiVersion>;
```
*/
export type SchemaOf<
  Name extends SchemaName<Version>,
  Version extends ApiVersion = ApiVersion,
> = OneSchema<SchemasIn<Version>[Name]>;

// The type of the schema with a name, as Zod's z.infer gives it.
export type SchemaInfer<
  Name extends SchemaName<Version>,
  Version extends ApiVersion = ApiVersion,
> = z.infer<SchemaOf<Name, Version>>;

// An event the agent sends, once parsed.
export type AgentEvent<Version extends ApiVersion = ApiVersion> = z.output<
  AgentEventSchema<Version>
>;

// An event the API sends a client, as it's built.
export type ApiEvent<Version extends ApiVersion = ApiVersion> = z.input<
  ApiEventSchema<Version>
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
  const Name extends SchemaName<Version>,
  Version extends ApiVersion,
>(name: Name, apiVersion: Version): SchemaOf<Name, Version> {
  const schemas: Record<string, z.ZodType> | undefined =
    schemasByVersion[apiVersion];
  const schema = schemas?.[name];
  if (!schema) {
    throw new Error(`No schema: ${name} for ${apiVersion}`);
  }
  return schema as SchemaOf<Name, Version>;
}

// The schema of every event the agent sends in a version, to parse one with.
export function getAgentEventSchema<Version extends ApiVersion>(
  apiVersion: Version,
): AgentEventSchema<Version> {
  return agentEventByVersion[apiVersion];
}

// The schema of every event the API sends a client in a version.
export function getApiEventSchema<Version extends ApiVersion>(
  apiVersion: Version,
): ApiEventSchema<Version> {
  return apiEventByVersion[apiVersion];
}

export function agentEventsById(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemasById(agentEventByVersion[apiVersion]);
}

export function apiEventsById(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemasById(apiEventByVersion[apiVersion]);
}

function eventSchemasById(
  events: z.ZodDiscriminatedUnion,
): Map<string, z.ZodObject> {
  return new Map(eventSchemas(events).map((event) => [schemaId(event), event]));
}

// The events a union accepts, with any union nested in it, such as of
// updates, flattened.
function eventSchemas(events: z.ZodDiscriminatedUnion): z.ZodObject[] {
  return events.options.flatMap((option) => {
    if (option instanceof z.ZodDiscriminatedUnion) {
      return eventSchemas(option);
    }
    if (option instanceof z.ZodObject) {
      return [option];
    }
    throw new TypeError('An event must be an object or a union of them');
  });
}

function schemaId(schema: z.ZodType): string {
  const id = schema.meta()?.id;
  if (id === undefined) {
    throw new Error('An event has no id');
  }
  return id;
}
