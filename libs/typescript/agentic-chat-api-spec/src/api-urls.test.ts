import { describe, expect, expectTypeOf, it } from 'vitest';

import { allApiVersions } from './api-version-helpers.ts';
import type { ApiVersion } from './api-versions.ts';
import { buildOpenApiDocument } from './openapi/document.ts';
import { buildUrl, type RouteKey } from './api-urls.ts';

const pathParameters = { conversationId: 'conversation-1', messageId: 'm-1' };

// The document's parameters are given inline, rather than by reference.
interface DocumentedOperation {
  operationId: RouteKey;
  parameters?: { in: string; name: string }[];
}

// Each operation in the document, by its operationId, with its path's
// parameters filled in from pathParameters, and a value for each of its
// query parameters.
function documentedUrls(apiVersion: ApiVersion) {
  return Object.entries(buildOpenApiDocument(apiVersion).paths ?? {}).flatMap(
    ([path, operations]) =>
      Object.values(operations ?? {})
        .filter((operation) => typeof operation?.operationId === 'string')
        .map((operation: DocumentedOperation) => {
          const query = Object.fromEntries(
            (operation.parameters ?? [])
              .filter((parameter) => parameter.in === 'query')
              .map((parameter) => [parameter.name, 'value']),
          );
          const filledPath = path.replaceAll(
            /\{(\w+)\}/g,
            (_placeholder, name: keyof typeof pathParameters) =>
              pathParameters[name],
          );
          const search = new URLSearchParams(query).toString();
          return {
            operationId: operation.operationId,
            query,
            url: search ? `${filledPath}?${search}` : filledPath,
          };
        }),
  );
}

describe('buildUrl', () => {
  it.each(allApiVersions())(
    "builds every operation's documented path and query in version %i",
    (apiVersion) => {
      for (const { operationId, query, url } of documentedUrls(apiVersion)) {
        // Typed loosely, as the types can't follow which query parameters
        // each of a union of routes takes.
        const parameters = { path: { apiVersion, ...pathParameters }, query };
        expect(buildUrl(operationId, parameters as never)).toBe(url);
      }
    },
  );

  it('encodes the values it puts in a path', () => {
    expect(
      buildUrl('showConversation', {
        path: { apiVersion: 1, conversationId: 'a/b' },
      }),
    ).toMatch(/\/a%2Fb$/);
  });

  it('leaves out query parameters without a value', () => {
    expect(
      buildUrl('listMessages', {
        path: { apiVersion: 1, conversationId: 'conversation-1' },
        query: { cursor: undefined },
      }),
    ).not.toContain('?');
  });
});

// Checked by the type checker.
describe('buildUrl types', () => {
  it("takes a route's path and query parameters", () => {
    type ListMessagesParameters = Parameters<
      typeof buildUrl<'listMessages'>
    >[1];

    expectTypeOf<ListMessagesParameters['path']>().toEqualTypeOf<
      { apiVersion: ApiVersion } & { conversationId: string }
    >();
    expectTypeOf<ListMessagesParameters['query']>().toEqualTypeOf<
      { cursor?: string } | undefined
    >();
  });

  it("doesn't take parameters a route doesn't have", () => {
    buildUrl('createFeedback', {
      // @ts-expect-error createFeedback's path needs a messageId
      path: { apiVersion: 1, conversationId: 'conversation-1' },
    });
    buildUrl('showConversation', {
      path: { apiVersion: 1, conversationId: 'conversation-1' },
      // @ts-expect-error showConversation has no query parameters
      query: { cursor: 'abc' },
    });
    buildUrl('listMessages', {
      path: { apiVersion: 1, conversationId: 'conversation-1' },
      // @ts-expect-error listMessages has no such query parameter
      query: { page: '2' },
    });
  });
});
