import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { apiSpecs } from './all.ts';

type ApiSpecs = typeof apiSpecs;

/**
The name of a schema in a version, or in every version if none is given.
*/
export type SchemaName<Version extends ApiVersion = ApiVersion> =
  keyof ApiSpecs[Version]['schemas'] & string;

/**
A schema by its name, in a version or in any version if none is given.

@example
```ts
type Body = z.input<SchemaOf<'Conversation'>>;
type V1Body = z.input<SchemaOf<'Conversation', typeof V1>>;
```
*/
export type SchemaOf<
  Name extends SchemaName<Version>,
  Version extends ApiVersion = ApiVersion,
> = ApiSpecs[Version]['schemas'][Name];

/**
An event the agent sends, once parsed.
*/
export type AgentEvent<Version extends ApiVersion = ApiVersion> = z.output<
  ApiSpecs[Version]['agentEvent']
>;

/**
An event the API sends a client, as the API builds it.
*/
export type ApiEvent<Version extends ApiVersion = ApiVersion> = z.input<
  ApiSpecs[Version]['apiEvent']
>;

export function getSchema<
  const Name extends SchemaName<Version>,
  Version extends ApiVersion,
>(name: Name, apiVersion: Version): SchemaOf<Name, Version> {
  return schemasIn(apiVersion)[name] as SchemaOf<Name, Version>;
}

export function schemasIn(apiVersion: ApiVersion): Record<string, z.ZodType> {
  return apiSpecs[apiVersion].schemas;
}

// The events a union of events accepts, with any union nested in it, such as
// of updates, flattened.
export function eventSchemas(events: z.ZodDiscriminatedUnion): z.ZodObject[] {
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

export function schemaId(schema: z.ZodType): string {
  const id = schema.meta()?.id;
  if (id === undefined) {
    throw new Error('The schema has no id');
  }
  return id;
}
