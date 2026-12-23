import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { getSchema } from '../schemas/index.ts';
import { errorResponses } from './errors.ts';

const responses = errorResponses(DEFAULT_API_VERSION);

function jsonSchema(response: (typeof responses)[keyof typeof responses]) {
  return response.content?.['application/json']?.schema as z.ZodType;
}

describe('errorResponses', () => {
  it("gives a general error response the version's HttpError schema", () => {
    expect(jsonSchema(responses.notFound)).toBe(
      getSchema('HttpError', DEFAULT_API_VERSION),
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
        details: [{ in: 'body', pointer: '', message: 'Invalid input' }],
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ ...error, errorType: 'general' }).success).toBe(
      true,
    );
  });
});
