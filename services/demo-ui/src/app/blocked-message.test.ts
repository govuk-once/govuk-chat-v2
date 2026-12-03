import type { ThreadMessage } from '@assistant-ui/react';
import { describe, expect, it } from 'vitest';
import { guardrailTriggeredIn, withBlockedMessage } from './blocked-message.ts';

const createdAt = new Date();

function userMessage(id: string, text: string): ThreadMessage {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    attachments: [],
    metadata: { custom: {} },
    createdAt,
  };
}

function assistantMessage(id: string, text?: string): ThreadMessage {
  return {
    id,
    role: 'assistant',
    content: text === undefined ? [] : [{ type: 'text', text }],
    status: { type: 'complete', reason: 'stop' },
    metadata: {
      unstable_state: {},
      unstable_annotations: [],
      unstable_data: [],
      steps: [],
      custom: {},
    },
    createdAt,
  };
}

describe('guardrailTriggeredIn', () => {
  it("returns the event's blocked message", () => {
    expect(
      guardrailTriggeredIn({
        blocked: 'assistant',
        content: 'Message blocked',
      }),
    ).toEqual({ content: 'Message blocked' });
  });

  it("returns nothing for a value in a shape we don't expect", () => {
    expect(guardrailTriggeredIn({ content: 1 })).toBeUndefined();
  });
});

describe('withBlockedMessage', () => {
  it("puts the blocked message in the run's last assistant message, and removes its others", () => {
    const earlierMessage = assistantMessage(
      'msg-0',
      'SSP is a weekly payment.',
    );
    const question = userMessage('user-1', 'How do I renew my passport?');

    expect(
      withBlockedMessage(
        [
          earlierMessage,
          question,
          assistantMessage('msg-1', 'Searching for passports'),
          assistantMessage('msg-2', 'A harmful message'),
        ],
        { content: 'Message blocked' },
      ),
    ).toEqual([
      earlierMessage,
      question,
      assistantMessage('msg-2', 'Message blocked'),
    ]);
  });

  it('puts the blocked message in the placeholder of a run that streamed nothing', () => {
    const question = userMessage('user-2', 'What do I need for a passport?');
    expect(
      withBlockedMessage([question, assistantMessage('placeholder')], {
        content: 'Message blocked',
      }),
    ).toEqual([question, assistantMessage('placeholder', 'Message blocked')]);
  });
});
