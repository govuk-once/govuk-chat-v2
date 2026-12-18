import {
  buildUrl,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyResult } from 'aws-lambda';
import type { StoredConversation } from '../../persistence/conversations.ts';

interface Conversation {
  id: string;
  type: 'conversation';
  firstMessageAt?: string;
  lastMessageAt?: string;
  messagesUrl: string;
}

function toConversation(
  { conversationId, firstMessageAt, lastMessageAt }: StoredConversation,
  apiVersion: ApiVersion,
): Conversation {
  return {
    id: conversationId,
    type: 'conversation',
    firstMessageAt,
    lastMessageAt,
    messagesUrl: buildUrl('listMessages', { apiVersion, conversationId }),
  };
}

export function conversationResponse(
  statusCode: number,
  conversation: StoredConversation,
  apiVersion: ApiVersion,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toConversation(conversation, apiVersion)),
  };
}
