import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { fetchSchema } from '../schemas/index.ts';
import { errorResponseSchemas } from './errors.ts';

const responses = errorResponseSchemas(DEFAULT_API_VERSION);

function jsonSchema(response: (typeof responses)[keyof typeof responses]) {
  return response.content?.['application/json']?.schema as z.ZodType;
}

describe('errorResponseSchemas', () => {
  it("gives a general error response the version's Error schema", () => {
    expect(jsonSchema(responses.notFound)).toBe(
      fetchSchema('Error', DEFAULT_API_VERSION),
    );
  });

  it('accepts a validation or a general error as unprocessable content', () => {
    const schema = jsonSchema(responses.unprocessableContent);
    const error = {
      type: 'error',
      status: 422,
      message: 'Unprocessable Content',
    };

    expect(
      schema.safeParse({
        ...error,
        errorType: 'validation',
        details: { formErrors: [], fieldErrors: {} },
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ ...error, errorType: 'general' }).success).toBe(
      true,
    );
  });
});
