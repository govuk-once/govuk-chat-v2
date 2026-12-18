import { NextRequest, type NextResponse } from 'next/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ClientModule from '#chat-api/client.ts';
import { endUserIdFor } from '#chat-api/end-user-id.ts';

const CONVERSATION_ID = crypto.randomUUID();
const NEW_CONVERSATION_ID = crypto.randomUUID();
const USER_SUB = crypto.randomUUID();
const SSE_EVENTS =
  'event: invokeStartedEvent\ndata: {"type":"invokeStartedEvent"}\n\n';
const MESSAGES_PAGE = { type: 'messagesPage', messages: [{ id: 'x' }] };
const EMPTY_MESSAGES_PAGE = { type: 'messagesPage', messages: [] };

const readSession = vi.fn<() => Promise<{ sub: string } | undefined>>();
const createConversation = vi.fn<typeof ClientModule.createConversation>();
const createMessage = vi.fn<typeof ClientModule.createMessage>();
const listMessages = vi.fn<typeof ClientModule.listMessages>();

const testEnv = {} as {
  GET: (request: NextRequest) => Promise<NextResponse>;
  POST: (request: NextRequest) => Promise<NextResponse>;
};

beforeAll(async () => {
  vi.doMock('#auth/session.ts', () => ({ readSession }));
  vi.doMock('#chat-api/client.ts', () => ({
    createConversation,
    createMessage,
    listMessages,
  }));
  const routeModule = await import('./route.ts');
  testEnv.GET = routeModule.GET;
  testEnv.POST = routeModule.POST;
});

beforeEach(() => {
  readSession.mockResolvedValue({ sub: USER_SUB });
  createConversation.mockResolvedValue(
    Response.json({ id: NEW_CONVERSATION_ID }, { status: 201 }),
  );
  createMessage.mockResolvedValue(new Response(SSE_EVENTS));
  listMessages.mockResolvedValue(Response.json(MESSAGES_PAGE));
});

function messagesRequest(
  init: { body?: unknown; cookie?: string } = {},
): NextRequest {
  const { body, cookie = `conversation_id=${CONVERSATION_ID}` } = init;
  return new NextRequest('http://localhost/api/chat/messages', {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie },
    body:
      body === undefined || typeof body === 'string'
        ? body
        : JSON.stringify(body),
  });
}

describe('GET', () => {
  it("returns the conversation's messages and renews the cookie", async () => {
    const request = messagesRequest();

    const response = await testEnv.GET(request);

    expect(listMessages).toHaveBeenCalledWith({
      conversationId: CONVERSATION_ID,
      endUserId: endUserIdFor(USER_SUB),
      signal: request.signal,
    });
    expect(await response.json()).toEqual(MESSAGES_PAGE);
    expect(response.cookies.get('conversation_id')?.value).toBe(
      CONVERSATION_ID,
    );
  });

  it('returns no messages when there is no conversation cookie', async () => {
    const response = await testEnv.GET(messagesRequest({ cookie: '' }));

    expect(await response.json()).toEqual(EMPTY_MESSAGES_PAGE);
    expect(listMessages).not.toHaveBeenCalled();
  });

  it('returns no messages and forgets the conversation when the API does not find it', async () => {
    listMessages.mockResolvedValueOnce(
      Response.json({ error: 'Not found' }, { status: 404 }),
    );

    const response = await testEnv.GET(messagesRequest());

    expect(await response.json()).toEqual(EMPTY_MESSAGES_PAGE);
    expect(response.cookies.get('conversation_id')?.value).toBe('');
  });

  it('returns the API status with a generic error when the API fails', async () => {
    listMessages.mockResolvedValueOnce(
      Response.json({ error: 'Internal Server Error' }, { status: 500 }),
    );

    const response = await testEnv.GET(messagesRequest());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Chat API request failed' });
  });

  it('returns 401 when the session is invalid', async () => {
    readSession.mockResolvedValue(undefined);

    const response = await testEnv.GET(messagesRequest());

    expect(response.status).toBe(401);
    expect(listMessages).not.toHaveBeenCalled();
  });
});

describe('POST', () => {
  it('adds the message to the conversation in the cookie and relays the stream', async () => {
    const request = messagesRequest({ body: { content: 'Who pays SSP?' } });

    const response = await testEnv.POST(request);

    expect(createConversation).not.toHaveBeenCalled();
    expect(createMessage).toHaveBeenCalledWith({
      conversationId: CONVERSATION_ID,
      endUserId: endUserIdFor(USER_SUB),
      content: 'Who pays SSP?',
      signal: request.signal,
    });
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(await response.text()).toBe(SSE_EVENTS);
  });

  it('creates a conversation for the first message and keeps it in a cookie', async () => {
    const response = await testEnv.POST(
      messagesRequest({ body: { content: 'Hello' }, cookie: '' }),
    );

    expect(createMessage).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: NEW_CONVERSATION_ID }),
    );
    expect(response.cookies.get('conversation_id')?.value).toBe(
      NEW_CONVERSATION_ID,
    );
  });

  it('returns the API status when creating the conversation fails', async () => {
    createConversation.mockResolvedValueOnce(
      Response.json({ error: 'Too many requests' }, { status: 429 }),
    );

    const response = await testEnv.POST(
      messagesRequest({ body: { content: 'Hello' }, cookie: '' }),
    );

    expect(response.status).toBe(429);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('returns the API status with a generic error and sets no cookies when the API rejects the message', async () => {
    createMessage.mockResolvedValueOnce(
      Response.json({ error: 'Busy' }, { status: 409 }),
    );

    const response = await testEnv.POST(
      messagesRequest({ body: { content: 'Hello' } }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Chat API request failed' });
    expect(response.cookies.getAll()).toEqual([]);
  });

  it('returns 401 when the session is invalid', async () => {
    readSession.mockResolvedValue(undefined);

    const response = await testEnv.POST(
      messagesRequest({ body: { content: 'Hello' } }),
    );

    expect(response.status).toBe(401);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it.each([
    ['the body is not JSON', 'not json'],
    ['the content is empty', { content: '' }],
    ['the body has other fields', { content: 'Hello', role: 'user' }],
  ])('returns 422 when %s', async (_case, body) => {
    const response = await testEnv.POST(messagesRequest({ body }));

    expect(response.status).toBe(422);
    expect(createMessage).not.toHaveBeenCalled();
  });
});
