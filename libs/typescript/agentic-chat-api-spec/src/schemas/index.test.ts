import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { z } from 'zod';

import {
  agentEventsById,
  apiEventsById,
  getSchema,
  type AgentEvent,
  type ApiEvent,
  type SchemaName,
  type SchemaOf,
} from './index.ts';
import type { Conversation } from './conversations.ts';
import type { ApiVersion } from '../api-versions.ts';
import { versions } from '../test-utils/api-versions.ts';
import { schemasByVersion } from '../versions/all.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('../versions/all.ts', async () => {
  const { versions } = await import('../test-utils/api-versions.ts');

  const event = (id: string, type: string, extra = {}) =>
    z.object({ type: z.literal(type), ...extra }).meta({ id });
  const update = (id: string, updateType: string) =>
    event(id, 'updateEvent', { updateType: z.literal(updateType) });

  return {
    schemasByVersion: Object.fromEntries([
      [versions.older, { Requested: z.string() }],
      [versions.newer, { Requested: z.number(), NotInOlder: z.string() }],
    ]),
    agentEventByVersion: {
      [versions.older]: z.discriminatedUnion('type', [
        event('AgentEvent', 'agentEvent'),
        z.discriminatedUnion('updateType', [
          update('FirstUpdateEvent', 'first'),
          update('SecondUpdateEvent', 'second'),
        ]),
      ]),
    },
    apiEventByVersion: {
      [versions.older]: z.discriminatedUnion('type', [
        event('ApiEvent', 'apiEvent'),
      ]),
    },
  };
});

describe('getSchema', () => {
  it('returns the schema of a name for a version', () => {
    const newer: Record<string, z.ZodType> = schemasByVersion[versions.newer];

    expect(getSchema('Requested' as SchemaName, versions.newer)).toBe(
      newer.Requested,
    );
  });

  it('throws for a name not in the version', () => {
    expect(() => getSchema('NotInOlder' as SchemaName, versions.older)).toThrow(
      'No schema',
    );
  });
});

// Checked by the type checker. They use the real schemas, as the types only
// know the real versions, which a test can't stand in for.
describe('getSchema types', () => {
  it('types the schema with a name', () => {
    expectTypeOf(getSchema<'Conversation', ApiVersion>).returns.toEqualTypeOf<
      typeof Conversation
    >();
  });

  it('only accepts the name of a schema', () => {
    // @ts-expect-error a name that isn't a schema's
    expectTypeOf<SchemaOf<'Conversaton'>>();
  });

  // TODO: test that several schemas of a name are combined into one, once a
  // schema differs between versions. The types only see the real versions,
  // so a test can't give its own.
});

// Checked by the type checker, with the real schemas, as for getSchema.
describe('event types', () => {
  type UserMessageUpdate = { updateType: 'userMessage' };

  it('types the events the agent sends', () => {
    expectTypeOf<
      Extract<AgentEvent, { type: 'invokeStartedEvent' }>
    >().not.toBeNever();
    expectTypeOf<Extract<AgentEvent, UserMessageUpdate>>().toBeNever();
  });

  it('types the events the API sends', () => {
    expectTypeOf<Extract<ApiEvent, UserMessageUpdate>>().not.toBeNever();
  });
});

describe('agentEventsById', () => {
  it("lists the agent's events in order, by id, with nested unions flattened", () => {
    expect(agentEventsById(versions.older).keys().toArray()).toEqual([
      'AgentEvent',
      'FirstUpdateEvent',
      'SecondUpdateEvent',
    ]);
  });
});

describe('apiEventsById', () => {
  it("lists the API's events", () => {
    expect(apiEventsById(versions.older).keys().toArray()).toEqual([
      'ApiEvent',
    ]);
  });
});
