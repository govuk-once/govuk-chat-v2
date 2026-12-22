import { describe, expect, it } from 'vitest';

import { apiSpecs } from '../versions/all.ts';
import { eventSchemas } from '../versions/index.ts';

// Names are used as OpenAPI component names, which must match this.
// https://spec.openapis.org/oas/v3.2.0#components-object
const SCHEMA_NAME_PATTERN = /^[\w.-]+$/;

const schemas = Object.entries(apiSpecs).flatMap(([apiVersion, spec]) =>
  Object.entries(spec.schemas).map(([name, schema]) => ({
    label: `${name} for ${apiVersion}`,
    name,
    schema,
  })),
);

const examples = schemas.flatMap(({ label, schema }) =>
  (schema.meta()?.examples ?? []).map((example: unknown) => ({
    label,
    schema,
    example,
  })),
);

const eventsByVersion = Object.entries(apiSpecs).map(([apiVersion, spec]) => ({
  apiVersion,
  events: eventSchemas(spec.apiEvent).map((schema) => ({
    name: schema.meta()?.id,
    type: schema.shape.type.value as string,
    title: schema.meta()?.title,
  })),
}));

describe("each version's schemas", () => {
  it.each(schemas)('are named by their id: $label', ({ name, schema }) => {
    expect(schema.meta()?.id).toBe(name);
    expect(name).toMatch(SCHEMA_NAME_PATTERN);
  });

  it.each(examples)('match their examples: $label', ({ schema, example }) => {
    expect(schema.safeParse(example).error).toBeUndefined();
  });
});

// The API reference docs title each event by its type, unless the event gives
// a title, so events sharing a type need titles to be told apart there.
describe("each version's API events", () => {
  it.each(eventsByVersion)(
    'have a title where they share a type: $apiVersion',
    ({ events }) => {
      const untitledSharingType = events
        .filter(
          (event) =>
            events.filter((other) => other.type === event.type).length > 1,
        )
        .filter((event) => event.title === undefined)
        .map((event) => event.name);

      expect(untitledSharingType).toEqual([]);
    },
  );

  it.each(eventsByVersion)("don't share a title: $apiVersion", ({ events }) => {
    const titles = events.flatMap((event) => event.title ?? []);

    expect(titles).toEqual([...new Set(titles)]);
  });
});
