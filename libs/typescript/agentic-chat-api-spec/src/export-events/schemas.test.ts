import { describe, expect, it, vi } from 'vitest';

import type { ApiVersion } from '../api-versions.ts';
import { versions } from '../test-utils/api-versions.ts';
import { buildExportSchema } from './schemas.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

// The older version is retired, so isn't exported. ChangedEvent changes in
// the newer version and is reused by the newest, which adds AddedEvent.
// SharedEvent and Shared are the same in every version, and Unrelated isn't
// an event's.
vi.mock('../versions/all.ts', async () => {
  const { z } = await import('zod');
  const { versions } = await import('../test-utils/api-versions.ts');

  const Shared = z.object({ text: z.string() }).meta({ id: 'Shared' });
  const Unrelated = z.object({ other: z.string() }).meta({ id: 'Unrelated' });
  const SharedEvent = z
    .object({ type: z.literal('sharedEvent'), shared: Shared })
    .meta({ id: 'SharedEvent' });
  const AddedEvent = z
    .object({ type: z.literal('addedEvent'), shared: Shared })
    .meta({ id: 'AddedEvent' });
  const changedEvent = { type: z.literal('changedEvent'), shared: Shared };
  const OlderChangedEvent = z.object(changedEvent).meta({ id: 'ChangedEvent' });
  const NewerChangedEvent = z
    .object({ ...changedEvent, extra: z.string() })
    .meta({ id: 'ChangedEvent' });

  const version = (
    ChangedEvent: typeof OlderChangedEvent,
    added: Record<string, typeof AddedEvent> = {},
  ) => ({
    schemas: { Shared, Unrelated, SharedEvent, ChangedEvent, ...added },
    events: z.discriminatedUnion('type', [
      ChangedEvent,
      SharedEvent,
      ...Object.values(added),
    ]),
  });
  const versionParts = [
    [versions.older, version(OlderChangedEvent)],
    [versions.newer, version(NewerChangedEvent)],
    [versions.newest, version(NewerChangedEvent, { AddedEvent })],
  ] as const;
  const events = Object.fromEntries(
    versionParts.map(([apiVersion, { events }]) => [apiVersion, events]),
  );

  return {
    schemasByVersion: Object.fromEntries(
      versionParts.map(([apiVersion, { schemas }]) => [apiVersion, schemas]),
    ),
    agentEventByVersion: events,
    apiEventByVersion: events,
  };
});

describe('buildExportSchema', () => {
  it('defines the schemas its events reach that the version introduced', () => {
    const jsonSchema = buildExportSchema(versions.newest);

    expect(Object.keys(jsonSchema.$defs ?? {})).toEqual(['AddedEvent']);
  });

  it("defines those an unsupported version introduced, as it isn't exported", () => {
    const jsonSchema = buildExportSchema(versions.newer);

    expect(jsonSchema.anyOf).toEqual([
      { $ref: '#/$defs/ChangedEvent' },
      { $ref: '#/$defs/SharedEvent' },
    ]);
    expect(new Set(Object.keys(jsonSchema.$defs ?? {}))).toEqual(
      new Set(['ChangedEvent', 'SharedEvent', 'Shared']),
    );
    expect(jsonSchema.$defs?.Shared).not.toHaveProperty('$schema');
  });

  it('refers to the version that introduced each of the rest', () => {
    const jsonSchema = buildExportSchema(versions.newest);

    expect(jsonSchema.anyOf).toEqual([
      { $ref: 'v2.json#/$defs/ChangedEvent' },
      { $ref: 'v2.json#/$defs/SharedEvent' },
      { $ref: '#/$defs/AddedEvent' },
    ]);
    expect(jsonSchema.$defs?.AddedEvent).toMatchObject({
      properties: { shared: { $ref: 'v2.json#/$defs/Shared' } },
    });
  });

  it('throws for a version with no schemas', () => {
    expect(() => buildExportSchema(4 as ApiVersion)).toThrow(
      'No schemas for 4',
    );
  });
});
