import { describe, expect, it } from 'vitest';
import { DEFAULT_API_VERSION } from '@govuk-chat-v2/agentic-chat-api-spec';
import { parseAgentEvent } from './agent-events.ts';

const BLOCK_ID = crypto.randomUUID();

function parse(event: unknown) {
  return parseAgentEvent(JSON.stringify(event), DEFAULT_API_VERSION);
}

describe('parseAgentEvent', () => {
  it('returns an event the agent emits', () => {
    const event = {
      type: 'textBlockDeltaEvent',
      blockId: BLOCK_ID,
      delta: 'Hi',
    };

    expect(parse(event)).toEqual(event);
  });

  it('tells updates apart by their updateType', () => {
    expect(
      parse({
        type: 'updateEvent',
        updateType: 'guardrailTriggered',
        source: 'userMessage',
      }),
    ).toBeDefined();
  });

  it.each([
    [
      'an event only the API emits',
      { type: 'updateEvent', updateType: 'userMessage', messageId: BLOCK_ID },
    ],
    ['an unknown event', { type: 'toolCallEvent' }],
  ])('drops %s', (_case, event) => {
    expect(parse(event)).toBeUndefined();
  });

  it("throws for an invalid event, without quoting what's in it", () => {
    expect(() =>
      parse({
        type: 'textBlockDeltaEvent',
        blockId: 'private words',
        delta: 'Hi',
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('private words'),
      }),
    );
  });

  it.each([
    ['is not JSON', 'private words'],
    ['is not an object', '"private words"'],
  ])('throws for data that %s, without quoting it', (_case, data) => {
    expect(() => parseAgentEvent(data, DEFAULT_API_VERSION)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('private words'),
      }),
    );
  });
});
