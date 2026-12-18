import type { Reaction } from '#chat-api/client.ts';
import type {
  Block,
  ComponentBlock,
  ConversationEvent,
  TextContent,
} from './conversation-events.ts';

export type MessageStatus = 'streaming' | 'complete' | 'failed' | 'cancelled';

// A message as the page holds it: the API's message, or one being streamed.
export interface ConversationMessage {
  // The API's id, or one the page made up until the API gives its own.
  id: string;
  role: 'user' | 'assistant';
  blocks: Block[];
  status: MessageStatus;
  failure?: TextContent;
  feedbackUrl?: string;
  feedback?: Reaction;
}

// A user message and the assistant message streamed in reply.
export interface Exchange {
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
}

function updateBlock(
  blocks: Block[],
  blockId: string,
  update: (block: Block) => Block,
): Block[] {
  return blocks.map((block) => (block.id === blockId ? update(block) : block));
}

function appendDelta(block: Block, delta: string): Block {
  return block.type === 'textBlock'
    ? {
        ...block,
        content: { ...block.content, text: block.content.text + delta },
      }
    : block;
}

function replaceData(block: Block, data: ComponentBlock['data']): Block {
  return block.type === 'componentBlock' ? { ...block, data } : block;
}

function applyBlockEvent(blocks: Block[], event: ConversationEvent): Block[] {
  switch (event.type) {
    case 'textBlockStartedEvent': {
      const content = {
        type: 'textContent' as const,
        text: '',
        format: event.format,
      };
      return [...blocks, { id: event.blockId, type: 'textBlock', content }];
    }
    case 'textBlockDeltaEvent': {
      return updateBlock(blocks, event.blockId, (block) =>
        appendDelta(block, event.delta),
      );
    }
    case 'componentBlockStartedEvent': {
      const { blockId: id, componentBlockType } = event;
      return [
        ...blocks,
        { id, type: 'componentBlock', componentBlockType, data: {} },
      ];
    }
    case 'componentBlockSnapshotEvent': {
      return updateBlock(blocks, event.blockId, (block) =>
        replaceData(block, event.data),
      );
    }
    case 'componentBlockEndedEvent': {
      return updateBlock(blocks, event.blockId, () => event.block);
    }
    case 'textBlockEvent':
    case 'componentBlockEvent': {
      return [...blocks, event.block];
    }
    default: {
      return blocks;
    }
  }
}

function applyAssistantEvent(
  message: ConversationMessage,
  event: ConversationEvent,
): ConversationMessage {
  switch (event.type) {
    case 'invokeSucceededEvent': {
      return { ...message, status: 'complete' };
    }
    case 'invokeFailedEvent': {
      return { ...message, status: 'failed', failure: event.content };
    }
    case 'updateEvent': {
      if (event.updateType === 'assistantMessage') {
        return {
          ...message,
          id: event.messageId,
          feedbackUrl: event.feedbackUrl ?? message.feedbackUrl,
        };
      }
      // The guardrail blocked what the assistant said so far, and the API
      // doesn't store it, so it's cleared here too.
      if (
        event.updateType === 'guardrailTriggered' &&
        event.clearAssistantMessage
      ) {
        return { ...message, blocks: [] };
      }
      return message;
    }
    default: {
      return { ...message, blocks: applyBlockEvent(message.blocks, event) };
    }
  }
}

export function applyConversationEvent(
  exchange: Exchange,
  event: ConversationEvent,
): Exchange {
  if (event.type === 'updateEvent' && event.updateType === 'userMessage') {
    return {
      ...exchange,
      userMessage: { ...exchange.userMessage, id: event.messageId },
    };
  }
  return {
    ...exchange,
    assistantMessage: applyAssistantEvent(exchange.assistantMessage, event),
  };
}
