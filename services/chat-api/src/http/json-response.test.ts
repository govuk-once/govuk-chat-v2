import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildJsonResponse } from './json-response.ts';

const BodySchema = z.strictObject({ name: z.string() });

describe('buildJsonResponse', () => {
  it('serialises a body that matches the schema', () => {
    const response = buildJsonResponse(200, BodySchema, { name: 'Ada' });

    expect(response).toEqual({
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Ada"}',
    });
  });

  it('throws for a body that does not match the schema', () => {
    const body = { name: 'Ada', extra: true } as unknown as { name: string };

    expect(() => buildJsonResponse(200, BodySchema, body)).toThrow(z.ZodError);
  });
});
