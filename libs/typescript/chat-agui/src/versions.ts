// The versions of the Chat AG-UI objects that a client can request. Clients
// can be on older versions, so an event or message is tied to the versions it
// is used in.

export const CHAT_AGUI_VERSIONS = ['2026-12-08'] as const;

export type ChatAguiVersion = (typeof CHAT_AGUI_VERSIONS)[number];

export const DEFAULT_AGUI_VERSION: ChatAguiVersion = '2026-12-08';
