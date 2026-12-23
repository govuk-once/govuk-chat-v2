import {
  buildUrl,
  type ApiVersion,
  type SchemaInfer,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyResult } from 'aws-lambda';

// firstMessageAt and lastMessageAt are left out until a conversation can
// have messages.
function toConversation(
  conversationId: string,
  apiVersion: ApiVersion,
): SchemaInfer<'Conversation'> {
  return {
    id: conversationId,
    type: 'conversation',
    messagesUrl: buildUrl('listMessages', {
      path: { apiVersion, conversationId },
    }),
  };
}

export function conversationResponse(
  statusCode: number,
  conversationId: string,
  apiVersion: ApiVersion,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toConversation(conversationId, apiVersion)),
  };
}
