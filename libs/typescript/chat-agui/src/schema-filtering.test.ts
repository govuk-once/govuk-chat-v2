import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { InvokeEventSchema } from './invoke-event-schemas.ts';
import { MessageSchema } from './message-schemas.ts';
import {
  eventTypeOf,
  invokeEventSchemaForType,
  messageSchemaFor,
  selectInvokeEventSchemas,
  selectMessageSchemas,
} from './schema-filtering.ts';
import { AGENT_SERVICE, API_SERVICE } from './services.ts';
import { DEFAULT_AGUI_VERSION } from './versions.ts';

vi.mock('./invoke-event-schemas.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./invoke-event-schemas.ts')>();
  const { InvokeEventSchema } = original;
  return {
    ...original,
    INVOKE_EVENT_SCHEMAS: [
      new InvokeEventSchema(
        'RunStarted',
        z.object({ type: z.literal('RUN_STARTED'), runId: z.string() }),
      ),
      new InvokeEventSchema(
        'TurnIds',
        z.object({ type: z.literal('CUSTOM'), turnId: z.string() }),
      ),
      new InvokeEventSchema(
        'Feedback',
        z.object({ type: z.literal('CUSTOM'), rating: z.number() }),
      ),
    ],
  };
});

const runStartedSchema = z.object({ type: z.literal('RUN_STARTED') });
const runFinishedSchema = z.object({ type: z.literal('RUN_FINISHED') });

describe('selectInvokeEventSchemas', () => {
  const forEveryService = new InvokeEventSchema('RunStarted', runStartedSchema);
  const forTheAgent = new InvokeEventSchema('RunFinished', runFinishedSchema, {
    services: [AGENT_SERVICE],
  });
  const inNoVersion = new InvokeEventSchema('RunError', runStartedSchema, {
    versions: [],
  });
  const events = [forEveryService, forTheAgent, inNoVersion];

  it('selects the events in the version for a service', () => {
    expect(
      selectInvokeEventSchemas(events, DEFAULT_AGUI_VERSION, API_SERVICE),
    ).toEqual([forEveryService]);
  });
});

describe('selectMessageSchemas', () => {
  it('selects the messages in the version', () => {
    const userSchema = z.object({
      role: z.literal('user'),
      content: z.string(),
    });
    const otherUserSchema = z.object({ role: z.literal('user') });
    const inVersion = new MessageSchema('UserMessage', userSchema);
    const inNoVersion = new MessageSchema(
      'RetiredUserMessage',
      otherUserSchema,
      {
        versions: [],
      },
    );

    expect(
      selectMessageSchemas([inVersion, inNoVersion], DEFAULT_AGUI_VERSION),
    ).toEqual([inVersion]);
  });
});

describe('invokeEventSchemaForType', () => {
  it('checks an event only against the schemas of its type', () => {
    expect(
      invokeEventSchemaForType(
        DEFAULT_AGUI_VERSION,
        API_SERVICE,
        'RUN_STARTED',
      )?.safeParse({ type: 'RUN_STARTED' }).error?.issues,
    ).toEqual([expect.objectContaining({ path: ['runId'] })]);
  });

  it('accepts an event matching any schema of a shared type', () => {
    const schema = invokeEventSchemaForType(
      DEFAULT_AGUI_VERSION,
      API_SERVICE,
      'CUSTOM',
    );

    expect(schema?.safeParse({ type: 'CUSTOM', turnId: 't' }).success).toBe(
      true,
    );
    expect(schema?.safeParse({ type: 'CUSTOM', rating: 5 }).success).toBe(true);
  });

  it('returns undefined for a type that is not an invoke event', () => {
    expect(
      invokeEventSchemaForType(
        DEFAULT_AGUI_VERSION,
        API_SERVICE,
        'TOOL_CALL_START',
      ),
    ).toBeUndefined();
  });

  it('returns undefined for no type', () => {
    expect(
      invokeEventSchemaForType(DEFAULT_AGUI_VERSION, API_SERVICE, undefined),
    ).toBeUndefined();
  });
});

describe('messageSchemaFor', () => {
  const messages = [
    new MessageSchema(
      'UserMessage',
      z.object({ role: z.literal('user'), content: z.string() }),
    ),
    new MessageSchema(
      'UserMessageWithName',
      z.object({ role: z.literal('user'), name: z.string() }),
    ),
    new MessageSchema(
      'RetiredUserMessage',
      z.object({ role: z.literal('user'), text: z.string() }),
      { versions: [] },
    ),
  ];
  const schema = messageSchemaFor(messages, DEFAULT_AGUI_VERSION);

  it('accepts a message matching any schema in the version', () => {
    expect(schema.safeParse({ role: 'user', content: 'Hi' }).success).toBe(
      true,
    );
    expect(schema.safeParse({ role: 'user', name: 'Sam' }).success).toBe(true);
  });

  it('rejects a message matching only a schema not in the version', () => {
    expect(schema.safeParse({ role: 'user', text: 'Hi' }).success).toBe(false);
  });
});

describe('eventTypeOf', () => {
  it('returns the type of an event', () => {
    expect(eventTypeOf({ type: 'RUN_STARTED' })).toBe('RUN_STARTED');
  });

  it.each([
    ['without a type', { runId: 'run-1' }],
    ['with a type that is not a string', { type: 1 }],
    ['that is not an object', 'RUN_STARTED'],
    // eslint-disable-next-line unicorn/no-null -- a streamed event can parse as null
    ['that is null', null],
  ])('returns undefined for an event %s', (_, event) => {
    expect(eventTypeOf(event)).toBeUndefined();
  });
});
