import {
  ExportedMessageRepository,
  type ThreadHistoryAdapter,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { fromAgUiMessages } from '@assistant-ui/react-ag-ui';
import type { Turn } from '#chat-api/client.ts';
import { assistantTurnIdPart } from './assistant-turn-id.ts';

interface TurnsBody {
  turns: Turn[];
}

function withAssistantTurn(
  message: ThreadMessageLike,
  { id, feedback }: Turn,
): ThreadMessageLike {
  const content =
    typeof message.content === 'string'
      ? [{ type: 'text' as const, text: message.content }]
      : message.content;
  return {
    ...message,
    content: [...content, assistantTurnIdPart(id)],
    metadata: feedback
      ? { ...message.metadata, submittedFeedback: { type: feedback.reaction } }
      : message.metadata,
  };
}

// Feedback is given on a turn, so an assistant turn stored as several
// messages carries its id on the last, as a streamed one does.
function toThreadMessages(turn: Turn): ThreadMessageLike[] {
  const messages = fromAgUiMessages(turn.messages);
  const lastMessage = messages.at(-1);
  return !lastMessage || turn.sender === 'user'
    ? messages
    : [...messages.slice(0, -1), withAssistantTurn(lastMessage, turn)];
}

export const threadHistory: ThreadHistoryAdapter = {
  async load() {
    const response = await fetch('/api/chat/turns');
    if (!response.ok) {
      throw new Error(`Turns request failed with status ${response.status}`);
    }

    const { turns } = (await response.json()) as TurnsBody;
    return ExportedMessageRepository.fromArray(
      turns.flatMap((turn) => toThreadMessages(turn)),
    );
  },
  // The Chat API stores each turn itself when a run finishes.
  async append() {},
};
