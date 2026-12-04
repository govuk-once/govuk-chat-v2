import type { APIGatewayProxyResult } from 'aws-lambda';
import {
  ThreadMessagesPathParametersSchema,
  ThreadMessagesQuerySchema,
  type ClientInputHeaders,
  type ThreadMessagesPathParameters,
  type ThreadMessagesQuery,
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
import { buildJsonResponse } from '../../http/json-response.ts';
import {
  MessagesPageSchema,
  type ResponseMessage,
} from '../../schemas/responses.ts';
import { logger } from '../../logging/logger.ts';
import {
  lookupThread,
  getMessagePage,
  type StoredMessage,
} from '../../persistence/messages.ts';
import type { Cursor } from '../../schemas/message-cursor.ts';

type ListMessagesEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ValidatedPathParametersEvent<ThreadMessagesPathParameters> &
  ValidatedQueryEvent<ThreadMessagesQuery>;

function messagesPageUrl(threadId: string, cursor: Cursor): string {
  return `/v1/threads/${threadId}/messages?cursor=${cursor.toString()}`;
}

function feedbackUrl(threadId: string, messageId: string): string {
  return `/v1/threads/${threadId}/messages/${messageId}/feedback`;
}

// Stored roles are only ever user or assistant; parsing the response rejects
// anything else.
function toResponseMessage(
  threadId: string,
  message: StoredMessage,
): ResponseMessage {
  const fields = {
    id: message.messageId,
    content: message.content,
    createdAt: message.createdAt,
  };
  if (message.role !== 'assistant') {
    return { ...fields, role: message.role as 'user' };
  }
  return message.feedback
    ? { ...fields, role: 'assistant', feedback: message.feedback }
    : {
        ...fields,
        role: 'assistant',
        feedbackUrl: feedbackUrl(threadId, message.messageId),
      };
}

async function listMessages(
  event: ListMessagesEvent,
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

  const page = await getMessagePage(thread.systemThreadId, cursor);

  const earlierMessagesUrl = page.earlier
    ? messagesPageUrl(threadId, page.earlier)
    : undefined;
  const laterMessagesUrl = page.later
    ? messagesPageUrl(threadId, page.later)
    : undefined;

  return buildJsonResponse(200, MessagesPageSchema, {
    messages: page.messages.map((message) =>
      toResponseMessage(threadId, message),
    ),
    earlierMessagesUrl,
    laterMessagesUrl,
  });
}

export const handler = endUserRequestHandler({
  errorMessage: 'Messages retrieval error',
  middleware: (stack) =>
    stack
      .use(
        zodPathParametersValidator(
          ThreadMessagesPathParametersSchema,
          'Messages retrieval error',
        ),
      )
      .use(
        zodQueryValidator(
          ThreadMessagesQuerySchema,
          'Messages retrieval error',
        ),
      ),
  handler: listMessages,
});
