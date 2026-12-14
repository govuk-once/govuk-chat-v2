import {
  ASSISTANT_MESSAGE_SCHEMAS,
  type MessageSchema,
  USER_MESSAGE_SCHEMAS,
} from './message-schemas.ts';
import { messageSchemaFor, selectMessageSchemas } from './schema-filtering.ts';
import type { ChatAguiVersion } from './versions.ts';

export function isValidUserMessage(
  version: ChatAguiVersion,
  message: unknown,
): boolean {
  return messageSchemaFor(USER_MESSAGE_SCHEMAS, version).safeParse(message)
    .success;
}

export function assertValidUserMessage(
  version: ChatAguiVersion,
  message: unknown,
): void {
  messageSchemaFor(USER_MESSAGE_SCHEMAS, version).parse(message);
}

export function getUserMessageSchemas(
  version: ChatAguiVersion,
): MessageSchema[] {
  return selectMessageSchemas(USER_MESSAGE_SCHEMAS, version);
}

export function isValidAssistantMessage(
  version: ChatAguiVersion,
  message: unknown,
): boolean {
  return messageSchemaFor(ASSISTANT_MESSAGE_SCHEMAS, version).safeParse(message)
    .success;
}

export function assertValidAssistantMessage(
  version: ChatAguiVersion,
  message: unknown,
): void {
  messageSchemaFor(ASSISTANT_MESSAGE_SCHEMAS, version).parse(message);
}

export function getAssistantMessageSchemas(
  version: ChatAguiVersion,
): MessageSchema[] {
  return selectMessageSchemas(ASSISTANT_MESSAGE_SCHEMAS, version);
}
