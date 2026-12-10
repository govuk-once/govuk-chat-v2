'use client';

import { HttpAgent } from '@ag-ui/client';
import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { useAgUiRuntime } from '@assistant-ui/react-ag-ui';
import { useState } from 'react';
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
    // A run that writes a preamble, then searches, streams two text
    // messages. The Chat API stores them as one assistant message, so the
    // page shows them as one too, rather than only after a reload.
    joinStrategy: 'concat-content',
    adapters: isNewConversation ? {} : { history: threadHistory },
  });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadIdContext value={threadId}>
        <Thread isNewConversation={isNewConversation} />
      </ThreadIdContext>
    </AssistantRuntimeProvider>
  );
}
