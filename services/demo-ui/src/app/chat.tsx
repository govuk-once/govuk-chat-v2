'use client';

import { HttpAgent } from '@ag-ui/client';
import {
  AssistantRuntimeProvider,
  ExportedMessageRepository,
} from '@assistant-ui/react';
import { useAgUiRuntime } from '@assistant-ui/react-ag-ui';
import { useEffect, useRef, useState } from 'react';
import {
  guardrailTriggeredIn,
  withBlockedMessage,
  type GuardrailTriggered,
} from './blocked-message.ts';
import { threadHistory } from './thread-history.ts';
import { ThreadIdContext } from './thread-id.ts';
import { Thread } from './thread.tsx';

function createAgent(threadId: string): HttpAgent {
  return new HttpAgent({ url: '/api/chat', threadId });
}

interface ChatProps {
  threadId: string;
  isNewConversation: boolean;
}

export function Chat({ threadId, isNewConversation }: ChatProps) {
  const [agent] = useState(() => createAgent(threadId));
  const runtime = useAgUiRuntime({
    agent,
    adapters: isNewConversation ? {} : { history: threadHistory },
  });
  const pendingBlock = useRef<GuardrailTriggered | undefined>(undefined);

  useEffect(() => {
    const subscription = agent.subscribe({
      onCustomEvent: ({ event }) => {
        if (event.name === 'guardrailTriggered') {
          pendingBlock.current = guardrailTriggeredIn(event.value);
        }
      },
    });
    return () => subscription.unsubscribe();
  }, [agent]);

  // The runtime finishes the run's messages as the run ends, so the blocked
  // message only goes in once it has stopped running.
  useEffect(
    () =>
      runtime.thread.subscribe(() => {
        const { isRunning, messages } = runtime.thread.getState();
        if (isRunning || !pendingBlock.current) {
          return;
        }
        const blocked = pendingBlock.current;
        pendingBlock.current = undefined;
        runtime.thread.import(
          ExportedMessageRepository.fromArray(
            withBlockedMessage(messages, blocked),
          ),
        );
      }),
    [runtime],
  );

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadIdContext value={threadId}>
        <Thread isNewConversation={isNewConversation} />
      </ThreadIdContext>
    </AssistantRuntimeProvider>
  );
}
