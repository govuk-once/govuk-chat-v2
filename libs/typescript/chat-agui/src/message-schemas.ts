import { AssistantMessageSchema, UserMessageSchema } from '@ag-ui/core/schemas';
import type { z } from 'zod';
import { assertValidSchemaName } from './schema-name.ts';
import { CHAT_AGUI_VERSIONS, type ChatAguiVersion } from './versions.ts';

interface MessageSchemaOptions {
  readonly versions?: readonly ChatAguiVersion[];
}

export class MessageSchema {
  readonly name: string;
  readonly schema: z.ZodObject;
  readonly versions: ReadonlySet<ChatAguiVersion>;

  constructor(
    name: string,
    schema: z.ZodObject,
    { versions = CHAT_AGUI_VERSIONS }: MessageSchemaOptions = {},
  ) {
    assertValidSchemaName(name);
    this.name = name;
    this.schema = schema;
    this.versions = new Set(versions);
  }
}

export const USER_MESSAGE_SCHEMAS: readonly MessageSchema[] = [
  new MessageSchema('UserMessage', UserMessageSchema),
];

export const ASSISTANT_MESSAGE_SCHEMAS: readonly MessageSchema[] = [
  new MessageSchema('AssistantMessage', AssistantMessageSchema),
];
