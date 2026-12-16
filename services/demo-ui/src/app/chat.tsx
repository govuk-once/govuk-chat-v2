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
    // A run can stream several text messages, such as a preamble before a
    // search. The Chat API stores them as one assistant message, so this
    // shows them as one while streaming too.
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
