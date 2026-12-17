import { describe, expect, it } from 'vitest';

import './all.ts';
import { registeredSchemas } from '../schema-register.ts';

const examples = [...registeredSchemas].flatMap(([apiVersion, schemas]) =>
  [...schemas].flatMap(([name, schema]) =>
    (schema.meta()?.examples ?? []).map((example: unknown) => ({
      label: `${name} for ${apiVersion}`,
      schema,
      example,
    })),
  ),
);

describe('registered schemas', () => {
  it.each(examples)('match their examples: $label', ({ schema, example }) => {
    expect(schema.safeParse(example).error).toBeUndefined();
  });
});
