import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readSession } from '#auth/session.ts';
import {
  createConversation,
  createMessage,
  listMessages,
} from '#chat-api/client.ts';
import { endUserIdFor } from '#chat-api/end-user-id.ts';
import { readJson } from '#lib/read-json.ts';
import {
  clearConversationId,
  readConversationId,
  setConversationId,
} from '../cookies.ts';

const messageBodySchema = z.strictObject({ content: z.string().min(1) });
const conversationSchema = z.looseObject({ id: z.uuid() });

// What the API returns for a conversation with no messages, for when there's
// no conversation yet.
const EMPTY_MESSAGES_PAGE = { type: 'messagesPage', messages: [] };

function errorResponse(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

async function upstreamError(upstream: Response): Promise<NextResponse> {
  await upstream.body?.cancel();
  return errorResponse(upstream.status, 'Chat API request failed');
}

// The page shows the latest page of messages; the API returns them oldest
// first, so they're in the order to render.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await readSession(request.cookies);
  if (!session) {
    return errorResponse(401, 'Not authenticated');
  }

  const conversationId = readConversationId(request.cookies);
  if (!conversationId) {
    return NextResponse.json(EMPTY_MESSAGES_PAGE);
  }

  const upstream = await listMessages({
    conversationId,
    endUserId: endUserIdFor(session.sub),
    signal: request.signal,
  });

  // An expired conversation can't be added to, so the next message starts a
  // new one.
  if (upstream.status === 404) {
    await upstream.body?.cancel();
    const response = NextResponse.json(EMPTY_MESSAGES_PAGE);
    clearConversationId(response);
    return response;
  }
  if (!upstream.ok) {
    return upstreamError(upstream);
  }

  const response = NextResponse.json(await upstream.json(), {
    headers: { 'Cache-Control': 'no-store' },
  });
  setConversationId(response, conversationId);
  return response;
}

// The conversation is created with its first message, so "New conversation"
// doesn't leave empty ones behind.
async function resolveConversationId(
  request: NextRequest,
  endUserId: string,
): Promise<string | Response> {
  const savedConversationId = readConversationId(request.cookies);
  if (savedConversationId) {
    return savedConversationId;
  }

  const upstream = await createConversation({
    endUserId,
    signal: request.signal,
  });
  return upstream.ok
    ? conversationSchema.parse(await upstream.json()).id
    : upstream;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await readSession(request.cookies);
  if (!session) {
    return errorResponse(401, 'Not authenticated');
  }

  const body = messageBodySchema.safeParse(await readJson(request));
  if (!body.success) {
    return errorResponse(422, 'Invalid request body');
  }

  const endUserId = endUserIdFor(session.sub);
  const conversationId = await resolveConversationId(request, endUserId);
  if (conversationId instanceof Response) {
    return upstreamError(conversationId);
  }

  const upstream = await createMessage({
    conversationId,
    endUserId,
    content: body.data.content,
    signal: request.signal,
  });
  if (!upstream.ok) {
    return upstreamError(upstream);
  }

  // The events are passed through as the API sent them: the browser checks
  // them against the spec's schemas as it reads them.
  const response = new NextResponse(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
    },
  });
  setConversationId(response, conversationId);
  return response;
}
