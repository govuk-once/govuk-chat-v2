import type { ApiVersion } from './api-versions.ts';

// Each operation's path within a version, as openapi/document.ts gives it.
const OPERATION_PATHS = {
  createConversation: '/conversations',
  showConversation: '/conversations/{conversationId}',
  listMessages: '/conversations/{conversationId}/messages',
  createMessage: '/conversations/{conversationId}/messages',
  createFeedback:
    '/conversations/{conversationId}/messages/{messageId}/feedback',
} as const;

// Each operation's query parameters, as openapi/document.ts gives them.
const OPERATION_QUERY_PARAMETERS = {
  createConversation: [],
  showConversation: [],
  listMessages: ['cursor'],
  createMessage: [],
  createFeedback: [],
} as const satisfies Record<OperationId, readonly string[]>;

type OperationId = keyof typeof OPERATION_PATHS;

// The names in a path's braces, such as conversationId.
type PathParameterName<Path extends string> =
  Path extends `${string}{${infer Name}}${infer Rest}`
    ? Name | PathParameterName<Rest>
    : never;

type QueryParameterName<Operation extends OperationId> =
  (typeof OPERATION_QUERY_PARAMETERS)[Operation][number];

type UrlParameters<Operation extends OperationId> = {
  apiVersion: ApiVersion;
} & Record<PathParameterName<(typeof OPERATION_PATHS)[Operation]>, string> &
  Partial<Record<QueryParameterName<Operation>, string>>;

function queryString(
  operationId: OperationId,
  values: Record<string, string | undefined>,
): string {
  const query = new URLSearchParams();
  const names: readonly string[] = OPERATION_QUERY_PARAMETERS[operationId];
  for (const name of names) {
    const value = values[name];
    if (value !== undefined) {
      query.set(name, value);
    }
  }
  return query.size > 0 ? `?${query.toString()}` : '';
}

/**
Builds the base relative URL of an operation, to give clients to follow. It's
in the version given, which should be the one the client asked for, as
clients of different versions can read the same conversation. A query
parameter left out isn't in the URL.
*/
export function buildUrl<Operation extends OperationId>(
  operationId: Operation,
  parameters: UrlParameters<Operation>,
): string {
  const values = parameters as Record<string, string | undefined>;
  const path = OPERATION_PATHS[operationId].replaceAll(
    /\{(\w+)\}/g,
    (_placeholder, name: string) => encodeURIComponent(values[name] ?? ''),
  );
  return `/agentic-chat/v${parameters.apiVersion}${path}${queryString(operationId, values)}`;
}
