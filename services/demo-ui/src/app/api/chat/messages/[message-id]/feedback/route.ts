import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readSession } from '#auth/session.ts';
import { createFeedback } from '#chat-api/client.ts';
import { endUserIdFor } from '#chat-api/end-user-id.ts';
import { readJson } from '#lib/read-json.ts';
import { readConversationId } from '../../../cookies.ts';

const messageIdSchema = z.uuid();
const feedbackBodySchema = z.strictObject({
  reaction: z.enum(['positive', 'negative']),
});

interface FeedbackRouteContext {
  params: Promise<{ 'message-id': string }>;
}

function errorResponse(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

// The upstream URL is built from the conversation cookie and the message id,
// rather than following the message's feedbackUrl from the browser, so the
// route can only reach the feedback endpoint.
export async function POST(
  request: NextRequest,
  { params }: FeedbackRouteContext,
): Promise<NextResponse> {
  const session = await readSession(request.cookies);
  if (!session) {
    return errorResponse(401, 'Not authenticated');
  }

  const conversationId = readConversationId(request.cookies);
  const { 'message-id': messageIdParameter } = await params;
  const messageId = messageIdSchema.safeParse(messageIdParameter);
  const body = feedbackBodySchema.safeParse(await readJson(request));
  if (!conversationId || !messageId.success || !body.success) {
    return errorResponse(422, 'Invalid request');
  }

  const upstream = await createFeedback({
    conversationId,
    messageId: messageId.data,
    endUserId: endUserIdFor(session.sub),
    reaction: body.data.reaction,
    signal: request.signal,
  });
  await upstream.body?.cancel();

  return upstream.ok
    ? NextResponse.json({}, { status: 201 })
    : errorResponse(upstream.status, 'Chat API request failed');
}
