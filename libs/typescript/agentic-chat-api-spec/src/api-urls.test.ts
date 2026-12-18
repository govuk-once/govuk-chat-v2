import { describe, expect, it } from 'vitest';

import { allApiVersions } from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';
import { buildOpenApiDocument } from './openapi/document.ts';
import { buildUrl } from './api-urls.ts';

const pathParameters = { conversationId: 'conversation-1', messageId: 'm-1' };

// Each operation in the document, by its operationId, with its path's
// parameters filled in from pathParameters, and the names of its query
// parameters.
function documentedOperations(apiVersion: ApiVersion) {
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
          queryParameterNames: (
            (operation.parameters ?? []) as Array<{
              in?: string;
              name?: string;
            }>
          )
            .filter((parameter) => parameter.in === 'query')
            .map((parameter) => parameter.name),
        })),
  );
}

describe('buildUrl', () => {
  it.each(allApiVersions())(
    "builds every operation's documented path and query in version %i",
    (apiVersion) => {
      for (const {
        operationId,
        url,
        queryParameterNames,
      } of documentedOperations(apiVersion)) {
        const query = Object.fromEntries(
          queryParameterNames.map((name) => [name, `${name}-value`]),
        );
        const queryString = new URLSearchParams(query).toString();

        expect(
          buildUrl(operationId, { apiVersion, ...pathParameters, ...query }),
        ).toBe(queryString ? `${url}?${queryString}` : url);
      }
    },
  );

  it('leaves out a query parameter without a value', () => {
    expect(
      buildUrl('listMessages', { apiVersion: 1, conversationId: 'a' }),
    ).not.toContain('?');
  });

  it('encodes the values it puts in a path or query', () => {
    expect(
      buildUrl('showConversation', { apiVersion: 1, conversationId: 'a/b' }),
    ).toMatch(/\/a%2Fb$/);
    expect(
      buildUrl('listMessages', {
        apiVersion: 1,
        conversationId: 'a',
        cursor: 'b&c',
      }),
    ).toMatch(/\?cursor=b%26c$/);
  });
});
