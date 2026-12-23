import type { ApiVersion } from './api-versions.ts';
import type { SchemaInfer, SchemaName } from './schemas/index.ts';

interface Route {
  // Its path within a version.
  path: string;
  // The schemas of the parameters in its path, other than the version, and
  // in its query.
  pathParameters?: string;
  queryParameters?: string;
}

// Each route, by its key, the operationId its OpenAPI document gives.
export const ROUTES = {
  createConversation: { path: '/conversations' },
  showConversation: {
    path: '/conversations/{conversationId}',
    pathParameters: 'ConversationPathParameters',
  },
  listMessages: {
    path: '/conversations/{conversationId}/messages',
    pathParameters: 'ConversationPathParameters',
    queryParameters: 'ListMessagesQueryParameters',
  },
  createMessage: {
    path: '/conversations/{conversationId}/messages',
    pathParameters: 'ConversationPathParameters',
  },
  createFeedback: {
    path: '/conversations/{conversationId}/messages/{messageId}/feedback',
    pathParameters: 'MessagePathParameters',
  },
} as const satisfies Record<string, Route>;

export type RouteKey = keyof typeof ROUTES;

// A route's path in a version, with its parameters still in braces, as
// the OpenAPI document gives it.
export function pathTemplate(
  routeKey: RouteKey,
  apiVersion: ApiVersion,
): string {
  return `/agentic-chat/v${apiVersion}${ROUTES[routeKey].path}`;
}

type ParametersOf<
  Id extends RouteKey,
  Key extends 'pathParameters' | 'queryParameters',
> =
  (typeof ROUTES)[Id] extends Record<Key, infer Name extends SchemaName>
    ? SchemaInfer<Name>
    : never;

// The version is in every path, so it's a path parameter, though each
// version's OpenAPI document gives it in the path itself.
type UrlParameters<Id extends RouteKey> = {
  path: { apiVersion: ApiVersion } & ([
    ParametersOf<Id, 'pathParameters'>,
  ] extends [never]
    ? unknown
    : ParametersOf<Id, 'pathParameters'>);
} & ([ParametersOf<Id, 'queryParameters'>] extends [never]
  ? { query?: never }
  : { query?: ParametersOf<Id, 'queryParameters'> });

/**
Builds the base relative URL of a route, to give clients to follow. It's
in the version given, which should be the one the client asked for, as
clients of different versions can read the same conversation.

@example
```ts
buildUrl('listMessages', {
  path: { apiVersion, conversationId },
  query: { cursor },
});
```
*/
export function buildUrl<Id extends RouteKey>(
  routeKey: Id,
  { path, query }: UrlParameters<Id>,
): string {
  const pathValues: Partial<Record<string, unknown>> = path;
  const url = pathTemplate(routeKey, path.apiVersion).replaceAll(
    /\{(\w+)\}/g,
    (_placeholder, name: string) =>
      encodeURIComponent(String(pathValues[name] ?? '')),
  );
  const search = new URLSearchParams(
    Object.entries(query ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  ).toString();
  return search ? `${url}?${search}` : url;
}
