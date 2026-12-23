import { globSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { allApiVersions } from '../api-version-helpers.ts';
import { schemasByVersion } from './all.ts';
import { apiEventsById } from '../schemas/index.ts';

// Names are used as OpenAPI component names, which must match this.
// https://spec.openapis.org/oas/v3.2.0#components-object
const SCHEMA_NAME_PATTERN = /^[\w.-]+$/;

const versionSchemas = Object.entries(schemasByVersion).flatMap(
  ([apiVersion, schemas]) =>
    Object.entries(schemas).map(([name, schema]) => ({
      label: `${name} for ${apiVersion}`,
      name,
      schema,
    })),
);

// Every schema with an id that a schema module exports.
const schemaModules: Record<string, unknown>[] = await Promise.all(
  globSync('../schemas/**/*.ts', { cwd: import.meta.dirname })
    .filter((path) => !path.endsWith('.test.ts'))
    .map((path) => import(path)),
);
const exportedSchemas = schemaModules
  .flatMap((module) => Object.values(module))
  .filter(
    (value): value is z.ZodType =>
      value instanceof z.ZodType && value.meta()?.id !== undefined,
  );

const examples = versionSchemas.flatMap(({ label, schema }) =>
  (schema.meta()?.examples ?? []).map((example: unknown) => ({
    label,
    schema,
    example,
  })),
);

const eventsByVersion = allApiVersions().map((apiVersion) => ({
  apiVersion,
  events: [...apiEventsById(apiVersion)].map(([name, schema]) => ({
    name,
    type: schema.shape.type.value as string,
    title: schema.meta()?.title,
  })),
}));

// A schema is only in the versions that list it, so one left out of every
// version is neither documented nor found by getSchema.
it('lists every schema in a version', () => {
  const listed = new Set<z.ZodType>(versionSchemas.map(({ schema }) => schema));
  const unlisted = exportedSchemas.filter((schema) => !listed.has(schema));

  expect(unlisted.map((schema) => schema.meta()?.id)).toEqual([]);
});

describe("each version's schemas", () => {
  // A schema is looked up by its name in a version, but documented by its id.
  it.each(versionSchemas)(
    'are named by their id: $label',
    ({ name, schema }) => {
      expect(schema.meta()?.id).toBe(name);
      expect(name).toMatch(SCHEMA_NAME_PATTERN);
    },
  );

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
