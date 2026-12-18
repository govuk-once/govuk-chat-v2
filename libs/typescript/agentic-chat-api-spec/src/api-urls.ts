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

type OperationId = keyof typeof OPERATION_PATHS;

// The names in a path's braces, such as conversationId.
type PathParameterName<Path extends string> =
  Path extends `${string}{${infer Name}}${infer Rest}`
    ? Name | PathParameterName<Rest>
    : never;

type UrlParameters<Operation extends OperationId> = {
  apiVersion: ApiVersion;
} & Record<PathParameterName<(typeof OPERATION_PATHS)[Operation]>, string>;

/**
Builds the base relative URL of an operation, to give clients to follow. It's
in the version given, which should be the one the client asked for, as
clients of different versions can read the same conversation.
*/
export function buildUrl<Operation extends OperationId>(
  operationId: Operation,
  parameters: UrlParameters<Operation>,
): string {
  const values = parameters as Record<string, string>;
  const path = OPERATION_PATHS[operationId].replaceAll(
    /\{(\w+)\}/g,
    (_placeholder, name: string) => encodeURIComponent(values[name] ?? ''),
  );
  return `/agentic-chat/v${parameters.apiVersion}${path}`;
}
