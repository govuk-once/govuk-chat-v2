import httpJsonBodyParser from '@middy/http-json-body-parser';
import type { APIGatewayProxyResult } from 'aws-lambda';
import {
  conversationSchemasFor,
  type ConversationRepresentation,
  type ConversationSchemas,
} from '../../agentic-chat-protocol/conversation-schemas.ts';
import type { AgenticChatVersion } from '../../agentic-chat-protocol/versions.ts';
import {
  agenticChatMediaType,
  agenticChatRequestValidator,
  type AgenticChatRequestEvent,
} from '../../http/agentic-chat-version.ts';
import { endUserRequestHandler } from '../../http/end-user-request-handler.ts';
import type { ValidatedHeadersEvent } from '../../http/zod-validator.ts';
import { logger } from '../../logging/logger.ts';
import {
  createConversation,
  type StoredConversation,
} from '../../persistence/conversations.ts';
import type { ClientInputHeaders } from '../../schemas/client-input.ts';

type CreateConversationEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  AgenticChatRequestEvent<ConversationSchemas>;

function conversationRepresentation(
  conversation: StoredConversation,
): ConversationRepresentation {
  const { conversationId } = conversation;
  return {
    id: conversationId,
    type: 'conversation',
    /* eslint-disable unicorn/no-null -- the contract sends null for a
       timestamp a conversation doesn't have yet */
    firstMessageAt: conversation.firstMessageAt ?? null,
    lastMessageAt: conversation.lastMessageAt ?? null,
    /* eslint-enable unicorn/no-null */
    messagesUrl: `/agentic-chat/conversations/${conversationId}/messages`,
  };
}

function conversationResponse(
  version: AgenticChatVersion,
  conversation: StoredConversation,
): APIGatewayProxyResult {
  const body = conversationSchemasFor(version).response.parse(
    conversationRepresentation(conversation),
  );
  return {
    statusCode: 201,
    headers: { 'Content-Type': agenticChatMediaType(version) },
    body: JSON.stringify(body),
  };
}

async function startConversation(
  event: CreateConversationEvent,
): Promise<APIGatewayProxyResult> {
  const { agenticChatVersion } = event;
  logger.appendKeys({ agenticChatVersion });

  const conversation = await createConversation({
    endUserId: event.headers['end-user-id'],
    firstMessageAt:
      event.agenticChatVersion === '2027-03-01'
        ? event.body.firstMessageAt
        : undefined,
  });
  logger.appendKeys({ conversationId: conversation.conversationId });

  return conversationResponse(agenticChatVersion, conversation);
}

export const handler = endUserRequestHandler({
  middleware: (stack) =>
    stack
      .use(httpJsonBodyParser())
      .use(
        agenticChatRequestValidator<ConversationSchemas>(
          conversationSchemasFor,
        ),
      ),
  handler: startConversation,
});
