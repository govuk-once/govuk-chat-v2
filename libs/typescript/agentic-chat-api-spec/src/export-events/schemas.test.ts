import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { versions } from '../test-utils/api-versions.ts';
import { buildExportSchema } from './schemas.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

// ChangedEvent changes in the newer version and is reused by the newest.
// SharedEvent and Shared are the same in every version, and Unrelated isn't
// an event's.
vi.mock('../versions/all.ts', async () => {
  const { versions } = await import('../test-utils/api-versions.ts');
  const Shared = z.object({ text: z.string() }).meta({ id: 'Shared' });
  const Unrelated = z.object({ other: z.string() }).meta({ id: 'Unrelated' });
  const SharedEvent = z
    .object({ type: z.literal('sharedEvent'), shared: Shared })
    .meta({ id: 'SharedEvent' });
  const changedEvent = { type: z.literal('changedEvent'), shared: Shared };
  const OlderChangedEvent = z.object(changedEvent).meta({ id: 'ChangedEvent' });
  const NewerChangedEvent = z
    .object({ ...changedEvent, extra: z.string() })
    .meta({ id: 'ChangedEvent' });
  const spec = (ChangedEvent: typeof OlderChangedEvent) => {
    const agentEvent = z.discriminatedUnion('type', [
      ChangedEvent,
      SharedEvent,
    ]);
    return {
      schemas: { Shared, Unrelated, SharedEvent, ChangedEvent },
      agentEvent,
      apiEvent: agentEvent,
    };
  };
  const newer = spec(NewerChangedEvent);
  return {
    apiSpecs: Object.fromEntries([
      [versions.older, spec(OlderChangedEvent)],
      [versions.newer, newer],
      [versions.newest, newer],
    ]),
  };
});

describe('buildExportSchema', () => {
  it('defines the schemas its events reach that the version introduced', () => {
    const jsonSchema = buildExportSchema(versions.older);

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
    const newer = buildExportSchema(versions.newer);
    const newest = buildExportSchema(versions.newest);

    expect(newer.$defs?.ChangedEvent).toMatchObject({
      properties: { shared: { $ref: 'v1.json#/$defs/Shared' } },
    });
    expect(Object.keys(newer.$defs ?? {})).toEqual(['ChangedEvent']);
    expect(newest.anyOf).toEqual([
      { $ref: 'v2.json#/$defs/ChangedEvent' },
      { $ref: 'v1.json#/$defs/SharedEvent' },
    ]);
    expect(newest.$defs).toEqual({});
  });

  it('throws for a version without schemas', () => {
    expect(() => buildExportSchema(4 as ApiVersion)).toThrow(
      'No schemas for 4',
    );
  });
});
