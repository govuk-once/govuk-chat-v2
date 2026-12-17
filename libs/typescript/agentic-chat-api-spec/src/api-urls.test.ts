import { describe, expect, it } from 'vitest';

import { allApiVersions } from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';
import { buildOpenApiDocument } from './openapi/document.ts';
import { buildUrl } from './api-urls.ts';

const pathParameters = { conversationId: 'conversation-1', messageId: 'm-1' };

// Each operation in the document, by its operationId, with its path's
// parameters filled in from pathParameters.
function documentedUrls(apiVersion: ApiVersion) {
  return Object.entries(buildOpenApiDocument(apiVersion).paths ?? {}).flatMap(
    ([path, operations]) =>
      Object.values(operations ?? {})
        .filter((operation) => typeof operation?.operationId === 'string')
        .map((operation) => ({
          operationId: operation.operationId as Parameters<typeof buildUrl>[0],
          url: path.replaceAll(
            /\{(\w+)\}/g,
            (_placeholder, name: keyof typeof pathParameters) =>
              pathParameters[name],
          ),
        })),
  );
}

describe('buildUrl', () => {
  it.each(allApiVersions())(
    "builds every operation's documented path in version %i",
    (apiVersion) => {
      for (const { operationId, url } of documentedUrls(apiVersion)) {
        expect(buildUrl(operationId, { apiVersion, ...pathParameters })).toBe(
          url,
        );
      }
    },
  );

  it('encodes the values it puts in a path', () => {
    expect(
      buildUrl('showConversation', { apiVersion: 1, conversationId: 'a/b' }),
    ).toMatch(/\/a%2Fb$/);
  });
});
