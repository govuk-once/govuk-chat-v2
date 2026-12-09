import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  INVOKE_EVENT_SCHEMAS,
  InvokeEventSchema,
} from './invoke-event-schemas.ts';
import { CHAT_SERVICES } from './services.ts';
import { CHAT_AGUI_VERSIONS } from './versions.ts';

const runStartedSchema = z.object({ type: z.literal('RUN_STARTED') });

describe('InvokeEventSchema', () => {
  it('defaults to every version and service', () => {
    const event = new InvokeEventSchema('RunStarted', runStartedSchema);

    expect(event.versions).toEqual(new Set(CHAT_AGUI_VERSIONS));
    expect(event.services).toEqual(new Set(CHAT_SERVICES));
  });

  it("rejects a name that can't be a file name or OpenAPI reference", () => {
    expect(
      () => new InvokeEventSchema('Run started', runStartedSchema),
    ).toThrow();
  });
});

describe('INVOKE_EVENT_SCHEMAS', () => {
  it('has no two events with the same name', () => {
    const names = INVOKE_EVENT_SCHEMAS.map((event) => event.name);

    expect(new Set(names).size).toBe(names.length);
  });

  const versionsAndServices = CHAT_AGUI_VERSIONS.flatMap((version) =>
    CHAT_SERVICES.map((service) => ({ version, service })),
  );

  it.each(versionsAndServices)(
    'uses each schema at most once for $service in $version',
    ({ version, service }) => {
      const schemas = INVOKE_EVENT_SCHEMAS.filter(
        (event) => event.versions.has(version) && event.services.has(service),
      ).map((event) => event.schema);

      expect(new Set(schemas).size).toBe(schemas.length);
    },
  );
});
