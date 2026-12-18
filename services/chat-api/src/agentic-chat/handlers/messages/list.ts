import {
  buildUrl,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyResult } from 'aws-lambda';
import type { ClientInputHeaders } from '../../../schemas/client-input.ts';
import type { ValidatedHeadersEvent } from '../../../http/zod-validator.ts';
import { endUserRequestHandler } from '../../../http/end-user-request-handler.ts';
import { logger } from '../../../logging/logger.ts';
import {
  apiVersionResolver,
  type ApiVersionEvent,
} from '../../http/api-version.ts';
import { errorResponses } from '../../http/errors.ts';
import {
  conversationPathSchema,
  listMessagesQuerySchema,
  type ConversationPath,
  type ListMessagesQuery,
} from '../../http/request-schemas.ts';
import {
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import type { StoredBlock } from '../../persistence/conversation-store.ts';
import { findConversation } from '../../persistence/conversations.ts';
import type { StoredFeedback } from '../../persistence/feedback.ts';
import type { MessageCursor } from '../../persistence/message-cursor.ts';
import {
  getMessagePage,
  type ListedMessage,
} from '../../persistence/messages.ts';

interface Message {
  id: string;
  type: 'message';
  messageType: ListedMessage['messageType'];
  addedAt: string;
  blocks: StoredBlock[];
  feedback?: StoredFeedback & { type: 'feedback' };
  feedbackUrl?: string;
}

interface MessagesPage {
  type: 'messagesPage';
  messages: Message[];
  earlierMessagesUrl?: string;
  laterMessagesUrl?: string;
}

type ListMessagesEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'pathParameters', ConversationPath> &
  ValidatedEvent<'queryStringParameters', ListMessagesQuery>;

// An assistant message has its feedback, or the URL to give some until it
// has, and a user message has neither.
function feedbackFields(
  message: ListedMessage,
  conversationId: string,
  apiVersion: ApiVersion,
): Pick<Message, 'feedback' | 'feedbackUrl'> {
  if (message.messageType !== 'assistant') {
    return {};
  }
  return message.feedback
    ? { feedback: { type: 'feedback', ...message.feedback } }
    : {
        feedbackUrl: buildUrl('createFeedback', {
          apiVersion,
          conversationId,
          messageId: message.messageId,
        }),
      };
}

function toMessage(
  message: ListedMessage,
  conversationId: string,
  apiVersion: ApiVersion,
): Message {
  return {
    id: message.messageId,
    type: 'message',
    messageType: message.messageType,
    addedAt: message.addedAt,
    blocks: message.blocks,
    ...feedbackFields(message, conversationId, apiVersion),
  };
}

function pageUrl(
  conversationId: string,
  apiVersion: ApiVersion,
  cursor: MessageCursor | undefined,
): string | undefined {
  return (
    cursor &&
    buildUrl('listMessages', {
      apiVersion,
      conversationId,
      cursor: cursor.toString(),
    })
  );
}

async function list(event: ListMessagesEvent): Promise<APIGatewayProxyResult> {
  const { apiVersion } = event;
  const { conversationId } = event.pathParameters;
  logger.appendKeys({ conversationId });

  const conversation = await findConversation(
    event.headers['end-user-id'],
    conversationId,
  );
  if (!conversation) {
    return errorResponses.general(404, 'Conversation not found');
  }

  const page = await getMessagePage(
    conversationId,
    event.queryStringParameters.cursor,
  );
  const body: MessagesPage = {
    type: 'messagesPage',
    messages: page.messages.map((message) =>
      toMessage(message, conversationId, apiVersion),
    ),
    earlierMessagesUrl: pageUrl(conversationId, apiVersion, page.earlier),
    laterMessagesUrl: pageUrl(conversationId, apiVersion, page.later),
  };

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const handler = endUserRequestHandler({
  errors: errorResponses,
  middleware: (stack) =>
    stack
      .use(apiVersionResolver())
      .use(versionedValidator('pathParameters', conversationPathSchema))
      .use(
        versionedValidator('queryStringParameters', listMessagesQuerySchema),
      ),
  handler: list,
});
