import { describe, expect, it } from 'vitest';
import middy from '@middy/core';
import { z } from 'zod';
import type { Context } from 'aws-lambda';
import type { AgenticChatVersion } from '../agentic-chat-protocol/versions.ts';
import { agenticChatRequestValidator } from './agentic-chat-version.ts';

const TEST_SCHEMAS = {
  '2026-12-01': { request: z.object({ older: z.string() }).strict() },
  '2027-03-01': { request: z.object({ newer: z.string() }).strict() },
};

function testSchemasFor<V extends AgenticChatVersion>(
  version: V,
): (typeof TEST_SCHEMAS)[V] {
  return TEST_SCHEMAS[version];
}

const OLDER_BODY = { older: 'body' };
const NEWER_BODY = { newer: 'body' };

const handler = middy()
  .use(agenticChatRequestValidator<typeof TEST_SCHEMAS>(testSchemasFor))
  .handler(async (event) => ({
    statusCode: 200,
    body: JSON.stringify({
      version: event.agenticChatVersion,
      body: event.body,
    }),
  }));

async function runHandler(headers: Record<string, string>, body: unknown) {
  const response = await handler(
    { headers, body } as unknown as Parameters<typeof handler>[0],
    {} as Context,
  );
  return { statusCode: response.statusCode, body: JSON.parse(response.body) };
}

function mediaType(version: string): string {
  return `application/vnd.agentic-chat+json; version=${version}`;
}

describe('agenticChatRequestValidator', () => {
  it.each([
    ['no headers', {}],
    [
      'plain JSON headers',
      { 'content-type': 'application/json', accept: '*/*' },
    ],
    [
      'the media type without a version',
      {
        'content-type': 'application/vnd.agentic-chat+json',
        accept: 'application/vnd.agentic-chat+json',
      },
    ],
  ])('uses the default version for %s', async (_case, headers) => {
    const response = await runHandler(headers, OLDER_BODY);

    expect(response).toEqual({
      statusCode: 200,
      body: { version: '2026-12-01', body: OLDER_BODY },
    });
  });

  it.each([
    ['Content-Type', { 'content-type': mediaType('2027-03-01') }],
    [
      'Accept, among other media types',
      { accept: `text/html, ${mediaType('2027-03-01')};q=0.9` },
    ],
    [
      'both headers',
      {
        'content-type': mediaType('2027-03-01'),
        accept: mediaType('2027-03-01'),
      },
    ],
  ])('uses the version named in %s', async (_case, headers) => {
    const response = await runHandler(headers, NEWER_BODY);

    expect(response).toEqual({
      statusCode: 200,
      body: { version: '2027-03-01', body: NEWER_BODY },
    });
  });

  it.each([
    [
      'Content-Type names an unknown version',
      { 'content-type': mediaType('2020-01-01') },
      415,
    ],
    [
      'Accept names an unknown version',
      { accept: mediaType('2020-01-01') },
      406,
    ],
    [
      'the headers name different versions',
      {
        'content-type': mediaType('2026-12-01'),
        accept: mediaType('2027-03-01'),
      },
      406,
    ],
  ])('refuses the request when %s', async (_case, headers, statusCode) => {
    const response = await runHandler(headers, OLDER_BODY);

    expect(response.statusCode).toBe(statusCode);
  });

  it("returns 422 when the body doesn't match the version's request schema", async () => {
    const response = await runHandler(
      { 'content-type': mediaType('2027-03-01') },
      OLDER_BODY,
    );

    expect(response.statusCode).toBe(422);
    expect(response.body.details.formErrors).not.toEqual([]);
  });
});
