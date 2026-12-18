import {
  getSchema,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { z } from 'zod';
import {
  MessageCursorSchema,
  type MessageCursor,
} from '../persistence/message-cursor.ts';

// TODO: getSchema types every schema as unknown, so each request type here is
// declared by hand, and tests parse with the spec's schemas to check them.
// Remove this and the declared types once getSchema types a schema by its
// name, in #620.
function specSchema<T>(name: string, apiVersion: ApiVersion): z.ZodType<T> {
  return getSchema(name, apiVersion) as z.ZodType<T>;
}

export interface ConversationPath {
  conversationId: string;
}

export function conversationPathSchema(
  apiVersion: ApiVersion,
): z.ZodType<ConversationPath> {
  return z.object({
    conversationId: specSchema<string>('ConversationIdPath', apiVersion),
  });
}

export interface TextInput {
  type: 'textInput';
  content: string;
  format: 'plain';
  idempotencyKey?: string;
}

export type CreateMessageRequest = TextInput;

export function createMessageRequestSchema(
  apiVersion: ApiVersion,
): z.ZodType<CreateMessageRequest> {
  return specSchema('CreateMessageRequest', apiVersion);
}

export interface MessagePath extends ConversationPath {
  messageId: string;
}

export function messagePathSchema(
  apiVersion: ApiVersion,
): z.ZodType<MessagePath> {
  return z.object({
    conversationId: specSchema<string>('ConversationIdPath', apiVersion),
    messageId: specSchema<string>('MessageIdPath', apiVersion),
  });
}

export interface CreateFeedbackRequest {
  reaction: 'positive' | 'negative';
}

export function createFeedbackRequestSchema(
  apiVersion: ApiVersion,
): z.ZodType<CreateFeedbackRequest> {
  return specSchema('CreateFeedbackRequest', apiVersion);
}

export interface ListMessagesQuery {
  cursor?: MessageCursor;
}

export function listMessagesQuerySchema(
  apiVersion: ApiVersion,
): z.ZodType<ListMessagesQuery> {
  return z.object({
    cursor: specSchema<string>('CursorQuery', apiVersion)
      .pipe(MessageCursorSchema)
      .optional(),
  });
}
