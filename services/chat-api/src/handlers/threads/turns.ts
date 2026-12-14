import type { APIGatewayProxyResult } from 'aws-lambda';
import {
  ThreadTurnsPathParametersSchema,
  ThreadTurnsQuerySchema,
  type ClientInputHeaders,
  type ThreadTurnsPathParameters,
  type ThreadTurnsQuery,
} from '../../schemas/client-input.ts';
import {
  zodPathParametersValidator,
  zodQueryValidator,
  type ValidatedHeadersEvent,
  type ValidatedPathParametersEvent,
  type ValidatedQueryEvent,
} from '../../http/zod-validator.ts';
import {
  buildJsonErrorResponse,
  type JsonErrorResponse,
} from '../../http/errors.ts';
import { endUserRequestHandler } from '../../http/end-user-request-handler.ts';
import { logger } from '../../logging/logger.ts';
import { lookupThread } from '../../persistence/threads.ts';
import { getTurnPage, type StoredTurn } from '../../persistence/turns.ts';
import type { TurnCursor } from '../../schemas/turn-cursor.ts';
import type { ResponseTurn, TurnsPage } from '../../schemas/responses.ts';

type ListTurnsEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ValidatedPathParametersEvent<ThreadTurnsPathParameters> &
  ValidatedQueryEvent<ThreadTurnsQuery>;

function turnsPageUrl(threadId: string, cursor: TurnCursor): string {
  return `/v1/threads/${threadId}/turns?cursor=${cursor.toString()}`;
}

function feedbackUrl(threadId: string, turnId: string): string {
  return `/v1/threads/${threadId}/turns/${turnId}/feedback`;
}

function toResponseTurn(threadId: string, turn: StoredTurn): ResponseTurn {
  const position = { id: turn.turnId, createdAt: turn.createdAt };
  if (turn.sender === 'user') {
    return { ...position, sender: turn.sender, messages: turn.messages };
  }
  const assistantTurn = {
    ...position,
    sender: turn.sender,
    messages: turn.messages,
  };
  return turn.feedback
    ? { ...assistantTurn, feedback: turn.feedback }
    : { ...assistantTurn, feedbackUrl: feedbackUrl(threadId, turn.turnId) };
}

async function listTurns(
  event: ListTurnsEvent,
): Promise<APIGatewayProxyResult | JsonErrorResponse> {
  const endUserId = event.headers['end-user-id'];
  const { threadId } = event.pathParameters;
  const { cursor } = event.queryStringParameters;
  logger.appendKeys({ userThreadId: threadId });

  const thread = await lookupThread({ endUserId, userThreadId: threadId });
  if (!thread) {
    return buildJsonErrorResponse(404, { error: 'Thread not found' });
  }
  logger.appendKeys({ systemThreadId: thread.systemThreadId });

  const page = await getTurnPage(thread.systemThreadId, cursor);

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      turns: page.turns.map((turn) => toResponseTurn(threadId, turn)),
      earlierTurnsUrl: page.earlier && turnsPageUrl(threadId, page.earlier),
      laterTurnsUrl: page.later && turnsPageUrl(threadId, page.later),
    } satisfies TurnsPage),
  };
}

export const handler = endUserRequestHandler({
  middleware: (stack) =>
    stack
      .use(zodPathParametersValidator(ThreadTurnsPathParametersSchema))
      .use(zodQueryValidator(ThreadTurnsQuerySchema)),
  handler: listTurns,
});
