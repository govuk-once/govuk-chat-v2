import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { buildOpenApiDocument } from './document.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

// Each version has the real schemas, so the document can be built, and
// test events.
vi.mock('../versions/all.ts', async () => {
  const { v1 } = await import('../versions/v1.ts');
  const { versions } = await import('../test-utils/api-versions.ts');
  const testEvent = (id: string, meta: z.GlobalMeta = {}) =>
    z
      .object({ type: z.literal(id.charAt(0).toLowerCase() + id.slice(1)) })
      .meta({ id, ...meta });
  const events = [
    testEvent('ExampledTestEvent', {
      examples: [{ type: 'exampledTestEvent' }],
    }),
    testEvent('ExamplelessTestEvent'),
    testEvent('TitledTestEvent', { title: 'Titled test event' }),
    z
      .strictObject({ type: z.literal('strictTestEvent') })
      .meta({ id: 'StrictTestEvent' }),
  ] as const;
  const agentEvent = z.discriminatedUnion('type', [
    ...events,
    testEvent('AgentOnlyTestEvent'),
  ]);
  return {
    apiSpecs: Object.fromEntries([
      [
        versions.older,
        {
          schemas: v1.schemas,
          agentEvent,
          apiEvent: z.discriminatedUnion('type', events),
        },
      ],
      [
        versions.newer,
        {
          schemas: v1.schemas,
          agentEvent,
          apiEvent: z.discriminatedUnion('type', [
            ...events,
            testEvent('NewerTestEvent'),
          ]),
        },
      ],
    ]),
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
      {},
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
