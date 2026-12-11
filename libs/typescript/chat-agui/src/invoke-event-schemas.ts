import {
  RunErrorEventSchema,
  RunFinishedEventSchema,
  RunStartedEventSchema,
  TextMessageContentEventSchema,
  TextMessageEndEventSchema,
  TextMessageStartEventSchema,
} from '@ag-ui/core/schemas';
import type { z } from 'zod';
import { assertValidSchemaName } from './schema-name.ts';
import { CHAT_SERVICES, type ChatService } from './services.ts';
import { CHAT_AGUI_VERSIONS, type ChatAguiVersion } from './versions.ts';

interface InvokeEventSchemaOptions {
  readonly versions?: readonly ChatAguiVersion[];
  readonly services?: readonly ChatService[];
}

// A schema with a literal `type`, as every AG-UI event has.
type InvokeEventZodSchema = z.ZodObject<{ type: z.ZodLiteral<string> }>;

export class InvokeEventSchema {
  readonly name: string;
  readonly type: string;
  readonly schema: InvokeEventZodSchema;
  readonly versions: ReadonlySet<ChatAguiVersion>;
  readonly services: ReadonlySet<ChatService>;

  constructor(
    name: string,
    schema: InvokeEventZodSchema,
    {
      versions = CHAT_AGUI_VERSIONS,
      services = CHAT_SERVICES,
    }: InvokeEventSchemaOptions = {},
  ) {
    assertValidSchemaName(name);
    this.name = name;
    this.type = schema.shape.type.value;
    this.schema = schema;
    this.versions = new Set(versions);
    this.services = new Set(services);
  }
}

export const INVOKE_EVENT_SCHEMAS: readonly InvokeEventSchema[] = [
  new InvokeEventSchema('RunStarted', RunStartedEventSchema),
  new InvokeEventSchema('RunFinished', RunFinishedEventSchema),
  new InvokeEventSchema('RunError', RunErrorEventSchema),
  new InvokeEventSchema('TextMessageStart', TextMessageStartEventSchema),
  new InvokeEventSchema('TextMessageContent', TextMessageContentEventSchema),
  new InvokeEventSchema('TextMessageEnd', TextMessageEndEventSchema),
];
