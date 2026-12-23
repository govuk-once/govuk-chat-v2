import { describe, expect, it } from 'vitest';
import type { AgentEvent } from '@govuk-chat-v2/agentic-chat-api-spec';
import { AssistantMessageBuilder } from './assistant-message-builder.ts';

const TEXT_BLOCK_ID = crypto.randomUUID();
const COMPONENT_BLOCK_ID = crypto.randomUUID();

const componentBlock = {
  id: COMPONENT_BLOCK_ID,
  type: 'componentBlock',
  componentBlockType: 'guardrailNotice',
  data: { content: { type: 'textContent', text: 'Blocked', format: 'plain' } },
  fallbackContent: { type: 'jsonPointer', pointer: '/data/content' },
} as const;

const textBlockEvents: AgentEvent[] = [
  { type: 'textBlockStartedEvent', blockId: TEXT_BLOCK_ID, format: 'markdown' },
  { type: 'textBlockDeltaEvent', blockId: TEXT_BLOCK_ID, delta: 'You can ' },
  { type: 'textBlockDeltaEvent', blockId: TEXT_BLOCK_ID, delta: 'claim' },
  { type: 'textBlockEndedEvent', blockId: TEXT_BLOCK_ID },
];

const clearEvent: AgentEvent = {
  type: 'updateEvent',
  updateType: 'guardrailTriggered',
  source: 'assistantMessage',
  clearAssistantMessage: true,
};

const textBlock = {
  id: TEXT_BLOCK_ID,
  type: 'textBlock',
  content: { type: 'textContent', text: 'You can claim', format: 'markdown' },
} as const;

function built(events: AgentEvent[]) {
  const builder = new AssistantMessageBuilder();
  for (const event of events) {
    builder.append(event);
  }
  return builder.build();
}

describe('AssistantMessageBuilder', () => {
  it("joins a streamed text block's deltas", () => {
    expect(built(textBlockEvents)).toEqual([textBlock]);
  });

  it('takes a streamed component block from its ended event', () => {
    expect(
      built([
        {
          type: 'componentBlockStartedEvent',
          blockId: COMPONENT_BLOCK_ID,
          componentBlockType: 'guardrailNotice',
        },
        {
          type: 'componentBlockSnapshotEvent',
          blockId: COMPONENT_BLOCK_ID,
          data: {},
        },
        {
          type: 'componentBlockEndedEvent',
          blockId: COMPONENT_BLOCK_ID,
          block: componentBlock,
        },
      ]),
    ).toEqual([componentBlock]);
  });

  it('orders blocks by when they started, not when they ended', () => {
    const [textStarted, ...textRest] = textBlockEvents;

    expect(
      built([
        textStarted,
        { type: 'componentBlockEvent', block: componentBlock },
        ...textRest,
      ]),
    ).toEqual([textBlock, componentBlock]);
  });

  it('clears the blocks so far when a guardrail says to', () => {
    expect(
      built([
        ...textBlockEvents,
        clearEvent,
        { type: 'componentBlockEvent', block: componentBlock },
      ]),
    ).toEqual([componentBlock]);
  });

  it('ignores later events for the blocks a guardrail cleared', () => {
    const [textStarted, ...textRest] = textBlockEvents;

    expect(
      built([
        textStarted,
        {
          type: 'componentBlockStartedEvent',
          blockId: COMPONENT_BLOCK_ID,
          componentBlockType: 'guardrailNotice',
        },
        clearEvent,
        ...textRest,
        {
          type: 'componentBlockSnapshotEvent',
          blockId: COMPONENT_BLOCK_ID,
          data: {},
        },
        {
          type: 'componentBlockEndedEvent',
          blockId: COMPONENT_BLOCK_ID,
          block: componentBlock,
        },
        { type: 'textBlockEvent', block: textBlock },
      ]),
    ).toEqual([textBlock]);
  });

  it("keeps the blocks when a guardrail doesn't say to clear them", () => {
    expect(
      built([
        ...textBlockEvents,
        {
          type: 'updateEvent',
          updateType: 'guardrailTriggered',
          source: 'userMessage',
        },
      ]),
    ).toEqual([textBlock]);
  });

  it.each<[string, AgentEvent[]]>([
    ['there are no blocks', []],
    ['a text block has not ended', textBlockEvents.slice(0, -1)],
    [
      'a component block has not ended',
      [
        {
          type: 'componentBlockStartedEvent',
          blockId: COMPONENT_BLOCK_ID,
          componentBlockType: 'guardrailNotice',
        },
      ],
    ],
  ])('throws on building when %s', (_case, events) => {
    expect(() => built(events)).toThrow();
  });

  it.each<[string, AgentEvent[]]>([
    ['text for a block that has not started', textBlockEvents.slice(1)],
    [
      'text for a block that has ended',
      [...textBlockEvents, textBlockEvents[1]],
    ],
    [
      'text for a block that ended before a guardrail cleared it',
      [...textBlockEvents, clearEvent, textBlockEvents[1]],
    ],
    [
      'a block that has already started',
      [...textBlockEvents, textBlockEvents[0]],
    ],
    [
      'a snapshot of a component block that has not started',
      [
        {
          type: 'componentBlockSnapshotEvent',
          blockId: COMPONENT_BLOCK_ID,
          data: {},
        },
      ],
    ],
    [
      'the end of a component block that has not started',
      [
        {
          type: 'componentBlockEndedEvent',
          blockId: COMPONENT_BLOCK_ID,
          block: componentBlock,
        },
      ],
    ],
  ])('throws for %s', (_case, events) => {
    const builder = new AssistantMessageBuilder();

    expect(() => {
      for (const event of events) {
        builder.append(event);
      }
    }).toThrow();
  });
});
