import { describe, expect, it } from 'vitest';
import {
  parseConversationEvent,
  readConversationEvents,
} from './conversation-events.ts';

const BLOCK_ID = crypto.randomUUID();

function serverSentEvents(
  ...events: object[]
): ReadableStream<Uint8Array<ArrayBuffer>> {
  return new Response(
    events
      .map((event) => `event: x\ndata: ${JSON.stringify(event)}\n\n`)
      .join(''),
  ).body!;
}

describe('parseConversationEvent', () => {
  it('reads an update by its updateType', () => {
    const event = {
      type: 'updateEvent',
      updateType: 'userMessage',
      messageId: crypto.randomUUID(),
    };

    expect(parseConversationEvent(JSON.stringify(event))).toEqual(event);
  });

  it('returns nothing for an event the version does not define', () => {
    expect(
      parseConversationEvent(JSON.stringify({ type: 'somethingNewEvent' })),
    ).toBeUndefined();
  });

  it('throws for an event that fails its schema', () => {
    expect(() =>
      parseConversationEvent(
        JSON.stringify({ type: 'textBlockDeltaEvent', blockId: BLOCK_ID }),
      ),
    ).toThrow('The Chat API sent an invalid textBlockDeltaEvent');
  });
});

describe('readConversationEvents', () => {
  it('yields each defined event in the stream', async () => {
    const delta = {
      type: 'textBlockDeltaEvent',
      blockId: BLOCK_ID,
      delta: 'Hi',
    };
    const events = await Array.fromAsync(
      readConversationEvents(
        serverSentEvents(
          delta,
          { type: 'somethingNewEvent' },
          {
            type: 'invokeSucceededEvent',
          },
        ),
      ),
    );

    expect(events).toEqual([delta, { type: 'invokeSucceededEvent' }]);
  });
});
