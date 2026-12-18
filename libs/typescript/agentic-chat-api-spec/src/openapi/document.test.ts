import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { registerEventSchema } from '../schema-register.ts';
import { buildOpenApiDocument } from './document.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

const testEvent = (type: string) => z.looseObject({ type: z.literal(type) });

registerEventSchema(
  'ExampledTestEvent',
  testEvent('exampledTestEvent').meta({
    examples: [{ type: 'exampledTestEvent' }],
  }),
);
registerEventSchema('ExamplelessTestEvent', testEvent('examplelessTestEvent'));
registerEventSchema('AgentOnlyTestEvent', testEvent('agentOnlyTestEvent'), {
  emittedBy: ['agent'],
});
registerEventSchema(
  'TestUpdateEvent',
  testEvent('updateEvent').extend({ updateType: z.literal('test') }),
);
registerEventSchema('NewerTestEvent', testEvent('newerTestEvent'), {
  apiVersions: [versions.newer],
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

  it('titles an update with its updateType', () => {
    const { events } = buildStreamEvents(versions.older);

    expect(events.has('updateEvent: test')).toBe(true);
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

  it("only includes an event in the versions it's registered for", () => {
    expect(buildStreamEvents(versions.older).events.has('newerTestEvent')).toBe(
      false,
    );
    expect(buildStreamEvents(versions.newer).events.has('newerTestEvent')).toBe(
      true,
    );
  });
});
