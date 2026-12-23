import { describe, expect, it } from 'vitest';
import { DEFAULT_API_VERSION } from '@govuk-chat-v2/agentic-chat-api-spec';
import { asyncChunks } from '../../test-utils/agent-stream.ts';
import { readAgentEvents } from './agent-events.ts';

const BLOCK_ID = crypto.randomUUID();

function read(...data: string[]) {
  return Array.fromAsync(
    readAgentEvents(
      asyncChunks(data.map((eventData) => `data: ${eventData}\n\n`)),
      DEFAULT_API_VERSION,
      {},
    ),
  );
}

function readEvents(...events: unknown[]) {
  return read(...events.map((event) => JSON.stringify(event)));
}

describe('readAgentEvents', () => {
  it('returns the events the agent emits', async () => {
    const event = {
      type: 'textBlockDeltaEvent',
      blockId: BLOCK_ID,
      delta: 'Hi',
    };

    expect(await readEvents(event, event)).toEqual([event, event]);
  });

  it('tells updates apart by their updateType', async () => {
    const events = await readEvents({
      type: 'updateEvent',
      updateType: 'guardrailTriggered',
      source: 'userMessage',
    });

    expect(events).toHaveLength(1);
  });

  it.each([
    [
      'an event only the API emits',
      { type: 'updateEvent', updateType: 'userMessage', messageId: BLOCK_ID },
    ],
    ['an unknown event', { type: 'toolCallEvent' }],
  ])('drops %s', async (_case, event) => {
    expect(await readEvents(event)).toEqual([]);
  });

  it("throws for an invalid event, without quoting what's in it", async () => {
    await expect(
      readEvents({
        type: 'textBlockDeltaEvent',
        blockId: 'private words',
        delta: 'Hi',
      }),
    ).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('private words'),
      }),
    );
  });

  it('throws for a known event with an unknown kind of block', async () => {
    await expect(
      readEvents({
        type: 'componentBlockEvent',
        block: {
          id: BLOCK_ID,
          type: 'componentBlock',
          componentBlockType: 'unknownComponent',
          data: {},
        },
      }),
    ).rejects.toThrow('invalid componentBlockEvent');
  });

  it.each([
    ['is not JSON', 'private words'],
    ['is not an object', '"private words"'],
  ])('throws for data that %s, without quoting it', async (_case, data) => {
    await expect(read(data)).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('private words'),
      }),
    );
  });
});
