import { describe, expect, it } from 'vitest';

import './all.ts';
import { registeredEvents, registeredSchemas } from '../schema-register.ts';

const examples = [...registeredSchemas].flatMap(([apiVersion, schemas]) =>
  [...schemas].flatMap(([name, schema]) =>
    (schema.meta()?.examples ?? []).map((example: unknown) => ({
      label: `${name} for ${apiVersion}`,
      schema,
      example,
    })),
  ),
);

const eventsByVersion = [...registeredEvents].map(([apiVersion, events]) => ({
  apiVersion,
  events: [...events].map(([name, { schema }]) => ({
    name,
    type: schema.shape.type.value as string,
    title: schema.meta()?.title,
  })),
}));

describe('registered schemas', () => {
  it.each(examples)('match their examples: $label', ({ schema, example }) => {
    expect(schema.safeParse(example).error).toBeUndefined();
  });
});

// The API reference docs title each event by its type, unless the event gives
// a title, so events sharing a type need titles to be told apart there.
describe('registered events', () => {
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
