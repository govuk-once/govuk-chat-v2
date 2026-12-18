import { describe, expect, it, vi } from 'vitest';
import middy from '@middy/core';
import type { Context } from 'aws-lambda';
import type { ApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';
import { z } from 'zod';
import { versionedValidator } from './versioned-validator.ts';

const apiVersion = 1000 as ApiVersion;
const schemaFor = vi.fn((_version: ApiVersion) =>
  z.strictObject({ id: z.uuid() }),
);
const validId = crypto.randomUUID();

describe('versionedValidator', () => {
  const handler = middy()
    .use(versionedValidator('body', schemaFor))
    .handler(async (event) => ({
      statusCode: 200,
      body: JSON.stringify(event.body),
    }));
  const eventWithBody = (body: unknown) =>
    ({ apiVersion, body }) as unknown as Parameters<typeof handler>[0];

  it("validates with the schema for the request's version", async () => {
    const response = await handler(
      eventWithBody({ id: validId }),
      {} as Context,
    );

    expect(schemaFor).toHaveBeenCalledWith(apiVersion);
    expect(JSON.parse(response.body)).toEqual({ id: validId });
  });

  it('rejects an invalid body with an agentic chat validation error', async () => {
    const response = await handler(
      eventWithBody({ id: 'not-a-uuid' }),
      {} as Context,
    );

    expect(response.statusCode).toBe(422);
    expect(JSON.parse(response.body)).toMatchObject({
      errorType: 'validation',
    });
  });
});

describe('versionedValidator for another part of the request', () => {
  it('validates that part, in place of the body', async () => {
    const handler = middy()
      .use(versionedValidator('pathParameters', schemaFor))
      .handler(async (event) => ({
        statusCode: 200,
        body: JSON.stringify(event.pathParameters),
      }));

    const response = await handler(
      {
        apiVersion,
        body: { id: 'not-a-uuid' },
        pathParameters: { id: validId },
      } as unknown as Parameters<typeof handler>[0],
      {} as Context,
    );

    expect(JSON.parse(response.body)).toEqual({ id: validId });
  });
});
