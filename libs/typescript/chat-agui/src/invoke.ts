import {
  INVOKE_EVENT_SCHEMAS,
  type InvokeEventSchema,
} from './invoke-event-schemas.ts';
import {
  eventTypeOf,
  invokeEventSchemaForType,
  selectInvokeEventSchemas,
} from './schema-filtering.ts';
import { API_SERVICE, type ChatService } from './services.ts';
import type { ChatAguiVersion } from './versions.ts';

interface InvokeEventOptions {
  readonly service?: ChatService;
}

export class UnknownInvokeEventError extends Error {
  readonly eventType: string | undefined;

  constructor(eventType: string | undefined) {
    super(`Unknown invoke event type: ${String(eventType)}`);
    this.name = 'UnknownInvokeEventError';
    this.eventType = eventType;
  }
}

export function isValidInvokeEvent(
  version: ChatAguiVersion,
  event: unknown,
  { service = API_SERVICE }: InvokeEventOptions = {},
): boolean {
  const schema = invokeEventSchemaForType(version, service, eventTypeOf(event));
  return schema?.safeParse(event).success ?? false;
}

// Throws an UnknownInvokeEventError if `event`'s type isn't one of the invoke
// events, or a ZodError, against that type's schema only, if it's malformed.
export function assertValidInvokeEvent(
  version: ChatAguiVersion,
  event: unknown,
  { service = API_SERVICE }: InvokeEventOptions = {},
): void {
  const type = eventTypeOf(event);
  const schema = invokeEventSchemaForType(version, service, type);
  if (!schema) {
    throw new UnknownInvokeEventError(type);
  }
  schema.parse(event);
}

export function getInvokeEventSchemas(
  version: ChatAguiVersion,
  { service = API_SERVICE }: InvokeEventOptions = {},
): InvokeEventSchema[] {
  return selectInvokeEventSchemas(INVOKE_EVENT_SCHEMAS, version, service);
}
