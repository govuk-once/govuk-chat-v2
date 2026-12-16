import type { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
// Loads every schema module, so that anything using these lookups finds
// every schema registered.
import './all.ts';
import { ORDERED_EVENTS } from './events/index.ts';
import {
  type EventEmitter,
  registeredEvents,
  registeredSchemas,
} from '../schema-register.ts';

export function fetchSchema(name: string, apiVersion: ApiVersion): z.ZodType {
  const schema = registeredSchemas.get(apiVersion)?.get(name);
  if (!schema) {
    throw new Error(`No schema registered: ${name} for ${apiVersion}`);
  }
  return schema;
}

export function agentEventSchemas(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemas(apiVersion, { emittedBy: 'agent' });
}

export function apiEventSchemas(
  apiVersion: ApiVersion,
): Map<string, z.ZodObject> {
  return eventSchemas(apiVersion, { emittedBy: 'api' });
}

function eventSchemas(
  apiVersion: ApiVersion,
  { emittedBy }: { emittedBy: EventEmitter },
): Map<string, z.ZodObject> {
  const events = registeredEvents.get(apiVersion) ?? new Map();
  return new Map(
    [...events]
      .filter(([, event]) => event.emittedBy.includes(emittedBy))
      .toSorted(([a], [b]) => eventPosition(a) - eventPosition(b))
      .map(([name, { schema }]) => [name, schema]),
  );
}

function eventPosition(name: string): number {
  const position = ORDERED_EVENTS.indexOf(name);
  return position === -1 ? ORDERED_EVENTS.length : position;
}
