import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  assertValidInvokeEvent,
  getInvokeEventSchemas,
  isValidInvokeEvent,
  UnknownInvokeEventError,
} from './invoke.ts';
import { INVOKE_EVENT_SCHEMAS } from './invoke-event-schemas.ts';
import { DEFAULT_AGUI_VERSION } from './versions.ts';

vi.mock('./invoke-event-schemas.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./invoke-event-schemas.ts')>();
  return {
    ...original,
    INVOKE_EVENT_SCHEMAS: [
      new original.InvokeEventSchema(
        'RunStarted',
        z.object({ type: z.literal('RUN_STARTED'), runId: z.string() }),
      ),
    ],
  };
});

const validEvent = { type: 'RUN_STARTED', runId: 'run-1' };
const malformedEvent = { type: 'RUN_STARTED' };
const unknownEvent = { type: 'TOOL_CALL_START' };

describe('isValidInvokeEvent', () => {
  it('accepts an event matching the schema for its type', () => {
    expect(isValidInvokeEvent(DEFAULT_AGUI_VERSION, validEvent)).toBe(true);
  });

  it('rejects an event not matching the schema for its type', () => {
    expect(isValidInvokeEvent(DEFAULT_AGUI_VERSION, malformedEvent)).toBe(
      false,
    );
  });

  it('rejects an event of a type that is not an invoke event', () => {
    expect(isValidInvokeEvent(DEFAULT_AGUI_VERSION, unknownEvent)).toBe(false);
  });
});

describe('assertValidInvokeEvent', () => {
  it('accepts an event matching the schema for its type', () => {
    expect(() =>
      assertValidInvokeEvent(DEFAULT_AGUI_VERSION, validEvent),
    ).not.toThrow();
  });

  it('throws a ZodError for an event not matching the schema for its type', () => {
    expect(() =>
      assertValidInvokeEvent(DEFAULT_AGUI_VERSION, malformedEvent),
    ).toThrow(z.ZodError);
  });

  it('throws an UnknownInvokeEventError for a type that is not an invoke event', () => {
    expect(() =>
      assertValidInvokeEvent(DEFAULT_AGUI_VERSION, unknownEvent),
    ).toThrow(UnknownInvokeEventError);
  });
});

describe('getInvokeEventSchemas', () => {
  it('returns the schemas in the version for the service', () => {
    expect(getInvokeEventSchemas(DEFAULT_AGUI_VERSION)).toEqual(
      INVOKE_EVENT_SCHEMAS,
    );
  });
});
