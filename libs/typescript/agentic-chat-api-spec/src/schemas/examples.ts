import { buildUrl } from '../api-urls.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';

// Keep these examples fixed values rather than ones generated at runtime, such
// as randomUUID() or new Date(). The committed OpenAPI documents are generated
// from the schemas, examples included, and CI fails if regenerating them changes
// anything.

// Values for the examples, kept here so they stay fixed and agree with each
// other: a URL names the same conversation as the example it appears in, and
// the dates follow one exchange in order.
export const exampleConversationId = '5e2d1c0b-3a4f-4e6d-9b8c-7a6f5e4d3c2b';
export const exampleUserMessageId = '4c8e2a6f-1d3b-4a5c-9e7f-0b2d4f6a8c1e';
export const exampleAssistantMessageId = '9a7c3e21-5b4d-4f6a-8c1e-2d3f4a5b6c7d';
export const exampleInvokeId = '3f0c8a52-6d1e-4b7a-9c2f-8e5d1a7b4c90';
export const exampleTextBlockId = '6b1f2c3d-4e5a-4b6c-8d7e-9f0a1b2c3d4e';
export const exampleComponentBlockId = '2d4e6f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f';

export const exampleUserMessageAddedAt = '2026-12-14T10:15:30Z';
export const exampleAssistantMessageAddedAt = '2026-12-14T10:15:32Z';
export const exampleFeedbackCreatedAt = '2026-12-14T10:16:05Z';

// Encoded like the Chat API's TurnCursor: base64url JSON of a direction and
// the createdAt and id of the message at the edge of the page.
export const exampleEarlierMessagesCursor =
  'eyJkaXJlY3Rpb24iOiJiZWZvcmUiLCJjcmVhdGVkQXQiOiIyMDI2LTEyLTE0VDEwOjE1OjMwWiIsInR1cm5JZCI6IjRjOGUyYTZmLTFkM2ItNGE1Yy05ZTdmLTBiMmQ0ZjZhOGMxZSJ9';
export const exampleLaterMessagesCursor =
  'eyJkaXJlY3Rpb24iOiJhZnRlciIsImNyZWF0ZWRBdCI6IjIwMjYtMTItMTRUMTA6MTU6MzJaIiwidHVybklkIjoiOWE3YzNlMjEtNWI0ZC00ZjZhLThjMWUtMmQzZjRhNWI2YzdkIn0';

// Typed, as buildUrl's types come from the schemas, which use these, so
// inferring them would be circular.
export const exampleMessagesUrl: string = buildUrl('listMessages', {
  path: {
    apiVersion: DEFAULT_API_VERSION,
    conversationId: exampleConversationId,
  },
});
export const exampleEarlierMessagesUrl: string = buildUrl('listMessages', {
  path: {
    apiVersion: DEFAULT_API_VERSION,
    conversationId: exampleConversationId,
  },
  query: { cursor: exampleEarlierMessagesCursor },
});
export const exampleLaterMessagesUrl: string = buildUrl('listMessages', {
  path: {
    apiVersion: DEFAULT_API_VERSION,
    conversationId: exampleConversationId,
  },
  query: { cursor: exampleLaterMessagesCursor },
});
export const exampleFeedbackUrl: string = buildUrl('createFeedback', {
  path: {
    apiVersion: DEFAULT_API_VERSION,
    conversationId: exampleConversationId,
    messageId: exampleAssistantMessageId,
  },
});
