import {
  buildUrl,
  DEFAULT_API_VERSION,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { fetchClientSecret } from '#lib/cognito-client-secret.ts';
import { requireEnv } from '#lib/env.ts';

const TOKEN_SCOPE = 'chat-api/invoke';
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

interface ChatApiConfig {
  chatApiUrl: string;
  tokenEndpoint: string;
  userPoolId: string;
  appClientId: string;
}

interface AccessToken {
  value: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
}

interface EndUserInput {
  endUserId: string;
  signal: AbortSignal;
}

export interface ConversationInput extends EndUserInput {
  conversationId: string;
}

export interface CreateMessageInput extends ConversationInput {
  content: string;
}

export type Reaction = 'positive' | 'negative';

export interface CreateFeedbackInput extends ConversationInput {
  messageId: string;
  reaction: Reaction;
}

// A property rather than a top-level `let`, which unicorn's lint rules reject.
const tokenCache: { token?: AccessToken } = {};

// Read on use rather than at import, unlike the Chat API, because `next build`
// imports route modules during CDK synth, where none of this is set.
function readConfig(): ChatApiConfig {
  return {
    chatApiUrl: requireEnv('CHAT_API_URL'),
    tokenEndpoint: requireEnv('COGNITO_TOKEN_ENDPOINT'),
    userPoolId: requireEnv('COGNITO_USER_POOL_ID'),
    appClientId: requireEnv('COGNITO_APP_CLIENT_ID'),
  };
}

async function fetchAccessToken(config: ChatApiConfig): Promise<AccessToken> {
  const clientSecret = await fetchClientSecret(
    config.userPoolId,
    config.appClientId,
  );
  const credentials = Buffer.from(
    `${config.appClientId}:${clientSecret}`,
  ).toString('base64');

  const response = await fetch(config.tokenEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: TOKEN_SCOPE,
    }),
  });
  if (!response.ok) {
    throw new Error(`Token request failed with status ${response.status}`);
  }

  const token = (await response.json()) as TokenResponse;
  return {
    value: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000,
  };
}

async function getAccessToken(config: ChatApiConfig): Promise<string> {
  if (
    !tokenCache.token ||
    Date.now() >= tokenCache.token.expiresAt - TOKEN_EXPIRY_MARGIN_MS
  ) {
    tokenCache.token = await fetchAccessToken(config);
  }
  return tokenCache.token.value;
}

async function requestChatApi(
  path: string,
  endUserId: string,
  init: RequestInit & { headers?: Record<string, string> },
): Promise<Response> {
  const config = readConfig();
  const accessToken = await getAccessToken(config);

  return fetch(`${config.chatApiUrl.replace(/\/$/, '')}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'end-user-id': endUserId,
      ...init.headers,
    },
  });
}

// The demo is a client of one version, so it pins the version it's built for.
const apiVersion = DEFAULT_API_VERSION;

export async function createConversation(
  input: EndUserInput,
): Promise<Response> {
  return requestChatApi(
    buildUrl('createConversation', { apiVersion }),
    input.endUserId,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: input.signal,
    },
  );
}

export async function createMessage(
  input: CreateMessageInput,
): Promise<Response> {
  const { conversationId } = input;
  return requestChatApi(
    buildUrl('createMessage', { apiVersion, conversationId }),
    input.endUserId,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ type: 'textInput', content: input.content }),
      signal: input.signal,
    },
  );
}

export async function listMessages(
  input: ConversationInput,
): Promise<Response> {
  const { conversationId } = input;
  return requestChatApi(
    buildUrl('listMessages', { apiVersion, conversationId }),
    input.endUserId,
    { signal: input.signal },
  );
}

export async function createFeedback(
  input: CreateFeedbackInput,
): Promise<Response> {
  const { conversationId, messageId } = input;
  return requestChatApi(
    buildUrl('createFeedback', { apiVersion, conversationId, messageId }),
    input.endUserId,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reaction: input.reaction }),
      signal: input.signal,
    },
  );
}
