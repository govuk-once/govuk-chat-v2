import { z } from 'zod';
import {
  INVOKE_EVENT_SCHEMAS,
  type InvokeEventSchema,
} from './invoke-event-schemas.ts';
import type { ChatService } from './services.ts';
import type { ChatAguiVersion } from './versions.ts';

export function selectInvokeEventSchemas(
  events: readonly InvokeEventSchema[],
  version: ChatAguiVersion,
  service: ChatService,
): InvokeEventSchema[] {
  return events.filter(
    (event) => event.versions.has(version) && event.services.has(service),
  );
}

function schemasByType(
  events: readonly InvokeEventSchema[],
): ReadonlyMap<string, z.ZodType> {
  const eventsByType = Map.groupBy(events, (event) => event.type);
  return new Map(
    [...eventsByType].map(([type, eventsOfType]) => [
      type,
      // Events can share a type, such as CUSTOM events. A union makes them one
      // schema, so a single parse accepts an event matching any of them and
      // fails with one ZodError saying why each didn't match.
      z.union(eventsOfType.map((event) => event.schema)),
    ]),
  );
}

// The Chat API validates every event it streams, so the schemas are grouped
// once per version and service. Keying on those alone, not the event's type,
// stops events of unknown types from growing the cache.
const schemasByTypeCache = new Map<string, ReadonlyMap<string, z.ZodType>>();

export function invokeEventSchemaForType(
  version: ChatAguiVersion,
  service: ChatService,
  type: string | undefined,
): z.ZodType | undefined {
  const key = `${version}/${service}`;
  let schemas = schemasByTypeCache.get(key);
  if (!schemas) {
    schemas = schemasByType(
      selectInvokeEventSchemas(INVOKE_EVENT_SCHEMAS, version, service),
    );
    schemasByTypeCache.set(key, schemas);
  }
  return type === undefined ? undefined : schemas.get(type);
}

export function eventTypeOf(event: unknown): string | undefined {
  const type =
    typeof event === 'object' && event !== null && 'type' in event
      ? event.type
      : undefined;
  return typeof type === 'string' ? type : undefined;
}
