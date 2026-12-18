import {
  useExternalStoreRuntime,
  type AppendMessage,
  type AssistantRuntime,
} from '@assistant-ui/react';
import { createContext, use, useEffect, useRef, useState } from 'react';
import type { Reaction } from '#chat-api/client.ts';
import { loadConversationMessages } from './conversation-history.ts';
import { readConversationEvents } from './conversation-events.ts';
import {
  applyConversationEvent,
  type ConversationMessage,
  type Exchange,
} from './conversation-message.ts';
import { toThreadMessage } from './thread-message.ts';

const SEND_FAILURES: Record<number, string> = {
  409: 'Wait for the reply to your last message before sending another.',
};
const DEFAULT_SEND_FAILURE = 'Your message could not be sent. Try again.';

function newExchange(text: string): Exchange {
  return {
    userMessage: {
      id: crypto.randomUUID(),
      role: 'user',
      blocks: [
        {
          id: crypto.randomUUID(),
          type: 'textBlock',
          content: { type: 'textContent', text, format: 'plain' },
        },
      ],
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

function failed(exchange: Exchange, text: string): Exchange {
  return {
    ...exchange,
    assistantMessage: {
      ...exchange.assistantMessage,
      status: 'failed',
      failure: { type: 'textContent', text, format: 'plain' },
    },
  };
}

function cancelled(exchange: Exchange): Exchange {
  return {
    ...exchange,
    assistantMessage: { ...exchange.assistantMessage, status: 'cancelled' },
  };
}

function messageText(message: AppendMessage): string {
  return message.content
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('');
}

// Sends the message and streams the reply, calling onChange as each event
// changes the exchange.
async function streamExchange(
  text: string,
  signal: AbortSignal,
  onChange: (exchange: Exchange) => void,
): Promise<void> {
  let exchange = newExchange(text);
  onChange(exchange);

  try {
    const response = await fetch('/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text }),
      signal,
    });
    if (!response.ok || !response.body) {
      onChange(
        failed(
          exchange,
          SEND_FAILURES[response.status] ?? DEFAULT_SEND_FAILURE,
        ),
      );
      return;
    }

    for await (const event of readConversationEvents(response.body)) {
      exchange = applyConversationEvent(exchange, event);
      onChange(exchange);
    }
    // A stream always ends by saying how the invocation went, so one that
    // doesn't was cut off.
    if (exchange.assistantMessage.status === 'streaming') {
      onChange(failed(exchange, DEFAULT_SEND_FAILURE));
    }
  } catch (error) {
    onChange(
      signal.aborted
        ? cancelled(exchange)
        : failed(exchange, DEFAULT_SEND_FAILURE),
    );
    if (!signal.aborted) {
      throw error;
    }
  }
}

interface ConversationState {
  // Messages before the latest exchange, such as those loaded from the API.
  earlierMessages: ConversationMessage[];
  latestExchange?: Exchange;
}

function allMessages({
  earlierMessages,
  latestExchange,
}: ConversationState): ConversationMessage[] {
  return latestExchange
    ? [
        ...earlierMessages,
        latestExchange.userMessage,
        latestExchange.assistantMessage,
      ]
    : earlierMessages;
}

export type RecordFeedback = (messageId: string, reaction: Reaction) => void;

// Feedback is stored on the page's own messages, which assistant-ui only
// reads, so the feedback buttons record it through this.
export const RecordFeedbackContext = createContext<RecordFeedback | undefined>(
  undefined,
);

export function useRecordFeedback(): RecordFeedback {
  const recordFeedback = use(RecordFeedbackContext);
  if (!recordFeedback) {
    throw new Error('useRecordFeedback must be used inside a conversation');
  }
  return recordFeedback;
}

export function useConversationRuntime(isNewConversation: boolean): {
  runtime: AssistantRuntime;
  recordFeedback: RecordFeedback;
} {
  const [state, setState] = useState<ConversationState>({
    earlierMessages: [],
  });
  const [isLoading, setIsLoading] = useState(!isNewConversation);
  const abortController = useRef<AbortController>(undefined);
  const messages = allMessages(state);
  const isRunning =
    state.latestExchange?.assistantMessage.status === 'streaming';

  useEffect(() => {
    if (isNewConversation) {
      return;
    }
    void loadConversationMessages()
      .then((earlierMessages) => setState({ earlierMessages }))
      .finally(() => setIsLoading(false));
  }, [isNewConversation]);

  async function onNew(message: AppendMessage): Promise<void> {
    abortController.current = new AbortController();
    setState((previous) => ({ earlierMessages: allMessages(previous) }));
    await streamExchange(
      messageText(message),
      abortController.current.signal,
      (latestExchange) =>
        setState((previous) => ({ ...previous, latestExchange })),
    );
  }

  async function onCancel(): Promise<void> {
    abortController.current?.abort();
  }

  function recordFeedback(messageId: string, reaction: Reaction): void {
    const withFeedback = (message: ConversationMessage) =>
      message.id === messageId
        ? { ...message, feedback: reaction, feedbackUrl: undefined }
        : message;
    setState(({ earlierMessages, latestExchange }) => ({
      earlierMessages: earlierMessages.map((message) => withFeedback(message)),
      latestExchange: latestExchange && {
        userMessage: latestExchange.userMessage,
        assistantMessage: withFeedback(latestExchange.assistantMessage),
      },
    }));
  }

  const runtime = useExternalStoreRuntime({
    messages,
    isRunning,
    isLoading,
    convertMessage: toThreadMessage,
    onNew,
    onCancel,
  });
  return { runtime, recordFeedback };
}
