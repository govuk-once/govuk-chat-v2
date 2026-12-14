export const AGENTIC_CHAT_MEDIA_TYPE = 'application/vnd.agentic-chat+json';

export const AGENTIC_CHAT_VERSIONS = ['2026-12-01', '2027-03-01'] as const;

export type AgenticChatVersion = (typeof AGENTIC_CHAT_VERSIONS)[number];

// What a request that doesn't name a version gets. Moving it is a breaking
// change for clients that don't send one.
export const DEFAULT_VERSION: AgenticChatVersion = '2026-12-01';
