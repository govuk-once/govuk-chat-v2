import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ClientModule from './client.ts';
import type { CreateMessageInput } from './client.ts';

const CHAT_API_URL = 'https://api.example.com/dev/';
const TOKEN_ENDPOINT = 'https://auth.example.com/oauth2/token';
const USER_POOL_ID = 'eu-west-1_example';
const APP_CLIENT_ID = 'example-client-id';
const CLIENT_SECRET = 'example-client-secret';
const ACCESS_TOKEN = 'example-access-token';
const TOKEN_LIFETIME_SECONDS = 3600;
const NOW = new Date('2026-09-24T12:00:00.000Z');

const fetchClientSecret =
  vi.fn<(userPoolId: string, clientId: string) => Promise<string>>();
const fetchMock = vi.fn<typeof fetch>();

const testEnv = {} as Pick<
  typeof ClientModule,
  'createConversation' | 'createMessage' | 'listMessages' | 'createFeedback'
>;

function createMessageInput(): CreateMessageInput {
  return {
    conversationId: crypto.randomUUID(),
    endUserId: crypto.randomUUID(),
    content: 'Tell me about SSP',
    signal: new AbortController().signal,
  };
}

function tokenResponse(): Response {
  return Response.json({
    access_token: ACCESS_TOKEN,
    expires_in: TOKEN_LIFETIME_SECONDS,
    token_type: 'Bearer',
  });
}

function tokenRequests(): Parameters<typeof fetch>[] {
  return fetchMock.mock.calls.filter(([url]) => url === TOKEN_ENDPOINT);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubEnv('CHAT_API_URL', CHAT_API_URL);
  vi.stubEnv('COGNITO_TOKEN_ENDPOINT', TOKEN_ENDPOINT);
  vi.stubEnv('COGNITO_USER_POOL_ID', USER_POOL_ID);
  vi.stubEnv('COGNITO_APP_CLIENT_ID', APP_CLIENT_ID);
  vi.stubGlobal('fetch', fetchMock);

  fetchClientSecret.mockResolvedValue(CLIENT_SECRET);
  fetchMock.mockImplementation(async (url) =>
    url === TOKEN_ENDPOINT ? tokenResponse() : new Response('upstream'),
  );

  // The token cache lives in module scope, so each test imports afresh.
  vi.resetModules();
  vi.doMock('#lib/cognito-client-secret.ts', () => ({ fetchClientSecret }));
  const clientModule = await import('./client.ts');
  testEnv.createConversation = clientModule.createConversation;
  testEnv.createMessage = clientModule.createMessage;
  testEnv.listMessages = clientModule.listMessages;
  testEnv.createFeedback = clientModule.createFeedback;
});

afterAll(() => {
  vi.useRealTimers();
});

describe('configuration', () => {
  it('throws when a variable is not configured', async () => {
    vi.stubEnv('CHAT_API_URL', undefined);

    await expect(testEnv.createMessage(createMessageInput())).rejects.toThrow(
      'CHAT_API_URL is not configured',
    );
  });
});

describe('requesting the Chat API', () => {
  it('fetches a token with the client secret once and reuses it', async () => {
    await testEnv.createMessage(createMessageInput());
    await testEnv.createMessage(createMessageInput());

    expect(fetchClientSecret).toHaveBeenCalledOnce();
    expect(fetchClientSecret).toHaveBeenCalledWith(USER_POOL_ID, APP_CLIENT_ID);
    expect(tokenRequests()).toHaveLength(1);
    const [, tokenInit] = tokenRequests()[0]!;
    expect(new Headers(tokenInit?.headers).get('Authorization')).toBe(
      `Basic ${btoa(`${APP_CLIENT_ID}:${CLIENT_SECRET}`)}`,
    );
  });

  it('fetches a new token once the cached one is within a minute of expiring', async () => {
    await testEnv.createMessage(createMessageInput());
    vi.setSystemTime(NOW.getTime() + (TOKEN_LIFETIME_SECONDS - 60) * 1000);
    await testEnv.createMessage(createMessageInput());

    expect(tokenRequests()).toHaveLength(2);
  });

  it('throws when the token request fails and does not cache the failure', async () => {
    fetchMock.mockResolvedValueOnce(new Response(undefined, { status: 400 }));

    await expect(testEnv.createMessage(createMessageInput())).rejects.toThrow(
      'Token request failed with status 400',
    );
    await testEnv.createMessage(createMessageInput());

    expect(tokenRequests()).toHaveLength(2);
  });
});

describe('createConversation', () => {
  it('posts an empty body to the conversations endpoint', async () => {
    const input = {
      endUserId: crypto.randomUUID(),
      signal: new AbortController().signal,
    };

    await testEnv.createConversation(input);

    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe(`${CHAT_API_URL}agentic-chat/v1/conversations`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{}');
  });
});

describe('createMessage', () => {
  it("posts the text input to the conversation's messages endpoint and returns the response", async () => {
    const input = createMessageInput();

    const response = await testEnv.createMessage(input);

    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe(
      `${CHAT_API_URL}agentic-chat/v1/conversations/${input.conversationId}/messages`,
    );
    expect(init?.signal).toBe(input.signal);
    expect(init?.headers).toEqual({
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      'end-user-id': input.endUserId,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      type: 'textInput',
      content: input.content,
    });
    expect(await response.text()).toBe('upstream');
  });
});

describe('listMessages', () => {
  it("gets the conversation's messages endpoint", async () => {
    const input = {
      conversationId: crypto.randomUUID(),
      endUserId: crypto.randomUUID(),
      signal: new AbortController().signal,
    };

    await testEnv.listMessages(input);

    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe(
      `${CHAT_API_URL}agentic-chat/v1/conversations/${input.conversationId}/messages`,
    );
    expect(init?.method).toBeUndefined();
  });
});

describe('createFeedback', () => {
  it("posts the reaction to the message's feedback endpoint", async () => {
    const input = {
      conversationId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
      endUserId: crypto.randomUUID(),
      reaction: 'positive' as const,
      signal: new AbortController().signal,
    };

    await testEnv.createFeedback(input);

    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe(
      `${CHAT_API_URL}agentic-chat/v1/conversations/${input.conversationId}/messages/${input.messageId}/feedback`,
    );
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ reaction: 'positive' }));
  });
});
