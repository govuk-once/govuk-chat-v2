import type { ApiVersion } from './api-versions.ts';

// Each route's path within a version, by its key, the operationId its
// OpenAPI document gives.
const ROUTES = {
  createConversation: '/conversations',
  showConversation: '/conversations/{conversationId}',
  listMessages: '/conversations/{conversationId}/messages',
  createMessage: '/conversations/{conversationId}/messages',
  createFeedback:
    '/conversations/{conversationId}/messages/{messageId}/feedback',
} as const;

export type RouteKey = keyof typeof ROUTES;

// A route's path in a version, with its parameters still in braces, as
// the OpenAPI document gives it.
export function pathTemplate(
  routeKey: RouteKey,
  apiVersion: ApiVersion,
): string {
  return `/agentic-chat/v${apiVersion}${ROUTES[routeKey]}`;
}

// The names in a path's braces, such as conversationId.
type PathParameterName<Path extends string> =
  Path extends `${string}{${infer Name}}${infer Rest}`
    ? Name | PathParameterName<Rest>
    : never;

type UrlParameters<Key extends RouteKey> = {
  apiVersion: ApiVersion;
} & Record<PathParameterName<(typeof ROUTES)[Key]>, string>;

/**
Builds the base relative URL of a route, to give clients to follow. It's
in the version given, which should be the one the client asked for, as
clients of different versions can read the same conversation.
*/
export function buildUrl<Key extends RouteKey>(
  routeKey: Key,
  parameters: UrlParameters<Key>,
): string {
  const values = parameters as Record<string, string>;
  return pathTemplate(routeKey, parameters.apiVersion).replaceAll(
    /\{(\w+)\}/g,
    (_placeholder, name: string) => encodeURIComponent(values[name] ?? ''),
  );
}
