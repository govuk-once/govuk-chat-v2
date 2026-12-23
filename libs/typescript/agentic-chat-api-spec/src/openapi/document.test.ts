import { describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

import { API_VERSION_STATUSES } from '../api-version-statuses.ts';
import type { ApiVersion } from '../api-versions.ts';
import { buildOpenApiDocument } from './document.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

// Each stand-in version has v1's schemas and events, as the document links
// to v1's events, with test events added, and the newer version has an
// event the others don't.
vi.mock('../versions/all.ts', async () => {
  const { z } = await import('zod');
  const { versions } = await import('../test-utils/api-versions.ts');
  const v1 = await import('../versions/v1.ts');

  const testEvent = (id: string, type: string, meta = {}) =>
    z.object({ type: z.literal(type) }).meta({ id, ...meta });
  const apiEvents: [z.ZodObject, ...z.ZodObject[]] = [
    testEvent('ExampledTestEvent', 'exampledTestEvent', {
      examples: [{ type: 'exampledTestEvent' }],
    }),
    testEvent('ExamplelessTestEvent', 'examplelessTestEvent'),
    testEvent('TitledTestEvent', 'titledTestEvent', {
      title: 'Titled test event',
    }),
    z
      .strictObject({ type: z.literal('strictTestEvent') })
      .meta({ id: 'StrictTestEvent' }),
  ];
  const agentOnlyEvent = testEvent('AgentOnlyTestEvent', 'agentOnlyTestEvent');

  const eventsByVersion = [
    [versions.older, apiEvents],
    [
      versions.newer,
      [...apiEvents, testEvent('NewerTestEvent', 'newerTestEvent')],
    ],
    [versions.newest, apiEvents],
  ] as const;
  const byVersion = (
    eventsFor: (events: readonly z.ZodObject[]) => z.ZodDiscriminatedUnion,
  ) =>
    Object.fromEntries(
      eventsByVersion.map(([version, events]) => [version, eventsFor(events)]),
    );

  return {
    schemasByVersion: Object.fromEntries(
      Object.values(versions).map((version) => [version, v1.schemas]),
    ),
    agentEventByVersion: byVersion((events) =>
      z.discriminatedUnion('type', [
        ...v1.agentEvent.options,
        ...events,
        agentOnlyEvent,
      ]),
    ),
    apiEventByVersion: byVersion((events) =>
      z.discriminatedUnion('type', [...v1.apiEvent.options, ...events]),
    ),
  };
});

interface StreamEvent {
  title: string;
  properties: {
    event: { const: string };
    data: { contentSchema: { $ref: string }; examples?: string[] };
  };
}

function buildStreamEvents(apiVersion: ApiVersion) {
  const document = buildOpenApiDocument(apiVersion);
  const basePath = `/agentic-chat/v${apiVersion}`;
  const stream = document.paths?.[
    basePath + '/conversations/{conversationId}/messages'
  ]?.post?.responses?.['200']?.content?.['text/event-stream'] as {
    itemSchema: { anyOf: StreamEvent[] };
  };
  return {
    components: Object.keys(document.components?.schemas ?? {}),
    events: new Map(
      stream.itemSchema.anyOf.map((event) => [event.title, event]),
    ),
  };
}

// Testing just the conditional paths of this function
describe('buildOpenApiDocument', () => {
  it("gives the version's status and what it means", () => {
    const { info } = buildOpenApiDocument(versions.newest);

    expect(info['x-status']).toBe('experimental');
    expect(info.description).toContain(API_VERSION_STATUSES.experimental);
  });

  it("gives the version's summary", () => {
    const { info } = buildOpenApiDocument(versions.newest);

    expect(info.description).toContain('Newest version');
  });

  it('wraps each event in a Server-Sent Event of its type', () => {
    const { events } = buildStreamEvents(versions.older);

    expect(events.get('exampledTestEvent')?.properties).toEqual({
      event: { type: 'string', const: 'exampledTestEvent' },
      data: expect.objectContaining({
        contentSchema: { $ref: '#/components/schemas/ExampledTestEvent' },
        examples: ['{"type":"exampledTestEvent"}'],
      }),
    });
  });

  it("titles an event by its schema's title, if it has one", () => {
    const { events } = buildStreamEvents(versions.older);

    expect(events.has('Titled test event')).toBe(true);
  });

  it('gives an event without examples no examples', () => {
    const { events } = buildStreamEvents(versions.older);

    expect(
      events.get('examplelessTestEvent')?.properties.data.examples,
    ).toBeUndefined();
  });

  it('leaves out events only the agent emits', () => {
    const { components, events } = buildStreamEvents(versions.older);

    expect(events.has('agentOnlyTestEvent')).toBe(false);
    expect(components).not.toContain('AgentOnlyTestEvent');
  });

  it('only includes an event in the versions that have it', () => {
    expect(buildStreamEvents(versions.older).events.has('newerTestEvent')).toBe(
      false,
    );
    expect(buildStreamEvents(versions.newer).events.has('newerTestEvent')).toBe(
      true,
    );
  });

  it('documents an object as allowing keys it does not list', () => {
    const schemas = buildOpenApiDocument(versions.older).components?.schemas;

    expect(schemas?.ExampledTestEvent).toHaveProperty(
      'additionalProperties',
      true,
    );
  });

  it('documents a strict object as allowing only the keys it lists', () => {
    const schemas = buildOpenApiDocument(versions.older).components?.schemas;

    expect(schemas?.StrictTestEvent).toHaveProperty(
      'additionalProperties',
      false,
    );
  });

  // A regression test: schemas used in both requests and responses, such as
  // TextBlock, were rendered with their keys in a different order for each,
  // so zod-openapi documented them twice, with an Output suffix.
  it('documents a schema used in requests and responses once', () => {
    const schemas = buildOpenApiDocument(versions.older).components?.schemas;

    expect(
      Object.keys(schemas ?? {}).filter((name) => name.endsWith('Output')),
    ).toEqual([]);
  });
});
