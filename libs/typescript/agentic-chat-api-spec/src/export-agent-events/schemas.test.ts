import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { registerEventSchema } from '../schema-register.ts';
import { versions } from '../test-utils/api-versions.ts';
import { schemasForExport } from './schemas.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('../schemas/all.ts', () => ({}));

describe('schemasForExport', () => {
  it("uses each event's schema for the version", () => {
    registerEventSchema('ChangedEvent', z.object({ older: z.string() }), {
      apiVersions: [versions.older],
    });
    registerEventSchema('ChangedEvent', z.object({ newer: z.string() }), {
      apiVersions: [versions.newer],
    });

    const jsonSchema = schemasForExport(versions.newer);

    expect(jsonSchema.$defs?.ChangedEvent).toMatchObject({
      properties: { newer: { type: 'string' } },
    });
  });
});
