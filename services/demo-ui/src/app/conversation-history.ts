import {
  DEFAULT_API_VERSION,
  getSchema,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { Reaction } from '#chat-api/client.ts';
import type { Block } from './conversation-events.ts';
import type { ConversationMessage } from './conversation-message.ts';

// TODO: declared by hand, as conversation-events.ts explains.
interface ApiMessage {
  id: string;
  messageType: 'user' | 'assistant';
  blocks: Block[];
  feedback?: { reaction: Reaction };
  feedbackUrl?: string;
}

interface MessagesPage {
  messages: ApiMessage[];
}

const messagesPageSchema = getSchema('MessagesPage', DEFAULT_API_VERSION);

function toConversationMessage(message: ApiMessage): ConversationMessage {
  return {
    id: message.id,
    role: message.messageType,
    blocks: message.blocks,
    // Only messages that were answered are stored.
    status: 'complete',
    feedbackUrl: message.feedbackUrl,
    feedback: message.feedback?.reaction,
  };
}

// The latest page of messages, up to 100. The demo doesn't page further back,
// as conversations with more are unlikely in a demo.
export async function loadConversationMessages(): Promise<
  ConversationMessage[]
> {
  const response = await fetch('/api/chat/messages');
  if (!response.ok) {
    throw new Error(`Messages request failed with status ${response.status}`);
  }

  const page = messagesPageSchema.parse(await response.json());
  return (page as MessagesPage).messages.map((message) =>
    toConversationMessage(message),
  );
}
