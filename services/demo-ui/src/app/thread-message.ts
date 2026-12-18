import type { MessageStatus, ThreadMessageLike } from '@assistant-ui/react';
import type { Block } from './conversation-events.ts';
import type { ConversationMessage } from './conversation-message.ts';

type ThreadMessagePart = Exclude<ThreadMessageLike['content'], string>[number];

// A component block becomes a data part named after its componentBlockType,
// so thread.tsx picks its component by name.
function toPart(block: Block): ThreadMessagePart {
  switch (block.type) {
    case 'textBlock':
    case 'fallbackBlock': {
      return { type: 'text', text: block.content.text };
    }
    case 'componentBlock': {
      return { type: `data-${block.componentBlockType}`, data: block };
    }
  }
}

function toStatus(message: ConversationMessage): MessageStatus {
  switch (message.status) {
    case 'streaming': {
      return { type: 'running' };
    }
    case 'complete': {
      return { type: 'complete', reason: 'stop' };
    }
    case 'cancelled': {
      return { type: 'incomplete', reason: 'cancelled' };
    }
    case 'failed': {
      return {
        type: 'incomplete',
        reason: 'error',
        error:
          message.failure?.text ?? 'Sorry, something went wrong. Try again.',
      };
    }
  }
}

export function toThreadMessage(
  message: ConversationMessage,
): ThreadMessageLike {
  const content = message.blocks.map((block) => toPart(block));
  if (message.role === 'user') {
    return { id: message.id, role: 'user', content };
  }
  return {
    id: message.id,
    role: 'assistant',
    content,
    status: toStatus(message),
    metadata: {
      submittedFeedback: message.feedback && { type: message.feedback },
      custom: { canGiveFeedback: message.feedbackUrl !== undefined },
    },
  };
}
