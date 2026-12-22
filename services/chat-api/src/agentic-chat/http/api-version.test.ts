import { describe, expect, it, vi } from 'vitest';
import middy from '@middy/core';
import type { Context } from 'aws-lambda';
import {
  supportedApiVersion,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { apiVersionResolver } from './api-version.ts';

vi.mock(import('@govuk-chat-v2/agentic-chat-api-spec'), async (original) => ({
  ...(await original()),
  supportedApiVersion: vi.fn(),
}));

const resolvedVersion = 1000 as ApiVersion;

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
    vi.mocked(supportedApiVersion).mockReturnValue(resolvedVersion);

    const response = await buildHandler()(
      eventForRoute('/agentic-chat/v1000/conversations'),
      {} as Context,
    );

    expect(supportedApiVersion).toHaveBeenCalledWith('v1000');
    expect(response.body).toBe(String(resolvedVersion));
  });
});
