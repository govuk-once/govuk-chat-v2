import { describe, expect, it } from 'vitest';
import type {
  ComponentBlock,
  ConversationEvent,
} from './conversation-events.ts';
import {
  applyConversationEvent,
  type Exchange,
} from './conversation-message.ts';

const BLOCK_ID = crypto.randomUUID();

function exchange(): Exchange {
  return {
    userMessage: {
      id: crypto.randomUUID(),
      role: 'user',
      blocks: [],
      status: 'complete',
    },
    assistantMessage: {
      id: crypto.randomUUID(),
      role: 'assistant',
      blocks: [],
      status: 'streaming',
    },
  };
}

function applyAll(events: ConversationEvent[]): Exchange {
  let result = exchange();
  for (const event of events) {
    result = applyConversationEvent(result, event);
  }
  return result;
}

function noticeBlock(text: string): ComponentBlock {
  return {
    id: BLOCK_ID,
    type: 'componentBlock',
    componentBlockType: 'guardrailNotice',
    data: { content: { type: 'textContent', text, format: 'plain' } },
  };
}

describe('applyConversationEvent', () => {
  it('builds a text block from its deltas', () => {
    const { assistantMessage } = applyAll([
      { type: 'textBlockStartedEvent', blockId: BLOCK_ID, format: 'markdown' },
      { type: 'textBlockDeltaEvent', blockId: BLOCK_ID, delta: 'You can ' },
      { type: 'textBlockDeltaEvent', blockId: BLOCK_ID, delta: 'claim' },
      { type: 'textBlockEndedEvent', blockId: BLOCK_ID },
    ]);

    expect(assistantMessage.blocks).toEqual([
      {
        id: BLOCK_ID,
        type: 'textBlock',
        content: {
          type: 'textContent',
          text: 'You can claim',
          format: 'markdown',
        },
      },
    ]);
  });

  it("replaces a streamed component block's data with each snapshot, then the ended block", () => {
    const started: ConversationEvent = {
      type: 'componentBlockStartedEvent',
      blockId: BLOCK_ID,
      componentBlockType: 'guardrailNotice',
    };
    const snapshot: ConversationEvent = {
      type: 'componentBlockSnapshotEvent',
      blockId: BLOCK_ID,
      data: { content: { text: 'Bl' } },
    };

    expect(applyAll([started, snapshot]).assistantMessage.blocks).toEqual([
      { ...noticeBlock(''), data: { content: { text: 'Bl' } } },
    ]);
    expect(
      applyAll([
        started,
        snapshot,
        {
          type: 'componentBlockEndedEvent',
          blockId: BLOCK_ID,
          block: noticeBlock('Blocked'),
        },
      ]).assistantMessage.blocks,
    ).toEqual([noticeBlock('Blocked')]);
  });

  it('adds a whole block', () => {
    const block = noticeBlock('Blocked');

    expect(
      applyAll([{ type: 'componentBlockEvent', block }]).assistantMessage
        .blocks,
    ).toEqual([block]);
  });

  it('clears the assistant message when a guardrail asks to, keeping blocks after it', () => {
    const { assistantMessage } = applyAll([
      { type: 'textBlockStartedEvent', blockId: BLOCK_ID, format: 'markdown' },
      { type: 'textBlockDeltaEvent', blockId: BLOCK_ID, delta: 'Blocked text' },
      {
        type: 'updateEvent',
        updateType: 'guardrailTriggered',
        clearAssistantMessage: true,
      },
      { type: 'componentBlockEvent', block: noticeBlock('Blocked') },
    ]);

    expect(assistantMessage.blocks).toEqual([noticeBlock('Blocked')]);
  });

  it('keeps the assistant message for a guardrail that does not clear it', () => {
    const { assistantMessage } = applyAll([
      { type: 'componentBlockEvent', block: noticeBlock('Blocked') },
      { type: 'updateEvent', updateType: 'guardrailTriggered' },
    ]);

    expect(assistantMessage.blocks).toHaveLength(1);
  });

  it("takes the API's ids for the messages, and the assistant message's feedbackUrl", () => {
    const userMessageId = crypto.randomUUID();
    const assistantMessageId = crypto.randomUUID();
    const feedbackUrl = `/agentic-chat/v1/conversations/x/messages/${assistantMessageId}/feedback`;

    const { userMessage, assistantMessage } = applyAll([
      {
        type: 'updateEvent',
        updateType: 'userMessage',
        messageId: userMessageId,
      },
      {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
      },
      {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
        feedbackUrl,
      },
    ]);

    expect(userMessage.id).toBe(userMessageId);
    expect(assistantMessage).toMatchObject({
      id: assistantMessageId,
      feedbackUrl,
    });
  });

  it('completes the assistant message when the invocation succeeds', () => {
    expect(
      applyAll([{ type: 'invokeSucceededEvent' }]).assistantMessage.status,
    ).toBe('complete');
  });

  it("fails the assistant message with the failure's content", () => {
    const content = {
      type: 'textContent' as const,
      text: 'Sorry, something went wrong.',
      format: 'plain' as const,
    };

    expect(
      applyAll([{ type: 'invokeFailedEvent', content }]).assistantMessage,
    ).toMatchObject({ status: 'failed', failure: content });
  });
});
