import { describe, expect, it, vi } from 'vitest';
import middy from '@middy/core';
import type { Context } from 'aws-lambda';
import {
  parseApiVersion,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { apiVersionResolver } from './api-version.ts';

vi.mock(import('@govuk-chat-v2/agentic-chat-api-spec'), async (original) => ({
  ...(await original()),
  parseApiVersion: vi.fn(),
}));

const parsedVersion = 1000 as ApiVersion;

function buildHandler() {
  return middy()
    .use(apiVersionResolver())
    .handler(async (event) => ({
      statusCode: 200,
      body: String(event.apiVersion),
    }));
}

function eventForRoute(resource: string) {
  return { resource } as unknown as Parameters<
    ReturnType<typeof buildHandler>
  >[0];
}

describe('apiVersionResolver', () => {
  it('gives the handler the version of the route', async () => {
    vi.mocked(parseApiVersion).mockReturnValue(parsedVersion);

    const response = await buildHandler()(
      eventForRoute('/agentic-chat/v1000/conversations'),
      {} as Context,
    );

    expect(parseApiVersion).toHaveBeenCalledWith('v1000');
    expect(response.body).toBe(String(parsedVersion));
  });

  it('throws for a route without a supported version', async () => {
    vi.mocked(parseApiVersion).mockReturnValue(undefined);

    await expect(
      buildHandler()(
        eventForRoute('/agentic-chat/conversations'),
        {} as Context,
      ),
    ).rejects.toThrow();
  });
});
