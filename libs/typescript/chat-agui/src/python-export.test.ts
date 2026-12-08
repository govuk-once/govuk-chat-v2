import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  exportAgentInvokeEventJsonSchemas,
  exportPythonVersions,
} from './python-export.ts';
import { CHAT_AGUI_VERSIONS, DEFAULT_AGUI_VERSION } from './versions.ts';

vi.mock('./versions.ts', () => ({
  CHAT_AGUI_VERSIONS: ['2026-12-08', '2027-01-15'],
  DEFAULT_AGUI_VERSION: '2026-12-08',
}));

vi.mock('./invoke-event-schemas.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./invoke-event-schemas.ts')>();
  return {
    ...original,
    INVOKE_EVENT_SCHEMAS: [
      new original.InvokeEventSchema(
        'RunStarted',
        z.object({ type: z.literal('RUN_STARTED') }),
      ),
      new original.InvokeEventSchema(
        'TurnIds',
        z.object({ type: z.literal('CUSTOM') }),
        { services: ['api'] },
      ),
    ],
  };
});

describe('exportAgentInvokeEventJsonSchemas', () => {
  const files = exportAgentInvokeEventJsonSchemas();

  it("exports each of the agent's events in each version to its own file", () => {
    expect(files.map(({ path }) => path)).toEqual(
      CHAT_AGUI_VERSIONS.map((version) => `${version}/RunStarted.json`),
    );
  });

  it('identifies each schema by its version and event', () => {
    const runStarted = files.find(
      ({ path }) => path === `${DEFAULT_AGUI_VERSION}/RunStarted.json`,
    );

    expect(runStarted?.schema).toMatchObject({
      $id: `urn:chat-agui:invoke-event:${DEFAULT_AGUI_VERSION}:RunStarted`,
      properties: { type: { const: 'RUN_STARTED' } },
    });
  });
});

describe('exportPythonVersions', () => {
  const source = exportPythonVersions();

  it('types the versions as a Literal', () => {
    expect(source).toContain(
      'type ChatAguiVersion = Literal["2026-12-08", "2027-01-15"]',
    );
  });

  it('lists the versions in order', () => {
    expect(source).toContain('= ("2026-12-08", "2027-01-15",)');
  });

  it('names the default version', () => {
    expect(source).toContain(
      'DEFAULT_AGUI_VERSION: Final[ChatAguiVersion] = "2026-12-08"',
    );
  });
});
