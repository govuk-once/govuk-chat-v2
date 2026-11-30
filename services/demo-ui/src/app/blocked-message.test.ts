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

function assistantMessage(id: string, text: string): ThreadMessage {
  return {
    id,
    role: 'assistant',
    content: [{ type: 'text', text }],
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
  it("returns the event's blocked message and message ids", () => {
    expect(
      guardrailTriggeredIn({
        blocked: 'assistant',
        messageIds: ['msg-1'],
        content: 'Answer blocked',
      }),
    ).toEqual({ messageIds: ['msg-1'], content: 'Answer blocked' });
  });

  it("returns nothing for a value in a shape we don't expect", () => {
    expect(guardrailTriggeredIn({ messageIds: 'msg-1' })).toBeUndefined();
  });
});

describe('withBlockedMessage', () => {
  it("puts the blocked message in the run's last message, and removes its others", () => {
    const earlierAnswer = assistantMessage('msg-0', 'SSP is a weekly payment.');
    const question = userMessage('user-1', 'How do I renew my passport?');

    expect(
      withBlockedMessage(
        [
          earlierAnswer,
          question,
          assistantMessage('msg-1', 'Searching for passports'),
          assistantMessage('msg-2', 'A harmful answer'),
        ],
        { messageIds: ['msg-1', 'msg-2'], content: 'Answer blocked' },
      ),
    ).toEqual([
      earlierAnswer,
      question,
      assistantMessage('msg-2', 'Answer blocked'),
    ]);
  });
});
