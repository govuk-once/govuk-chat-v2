export const AGENT_SERVICE = 'agent';
export const API_SERVICE = 'api';

export const CHAT_SERVICES = [AGENT_SERVICE, API_SERVICE] as const;

export type ChatService = (typeof CHAT_SERVICES)[number];
