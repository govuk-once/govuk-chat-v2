'use client';

import { AssistantRuntimeProvider } from '@assistant-ui/react';
import {
  RecordFeedbackContext,
  useConversationRuntime,
} from './conversation-runtime.ts';
import { Thread } from './thread.tsx';

export function Chat({ isNewConversation }: { isNewConversation: boolean }) {
  const { runtime, recordFeedback } = useConversationRuntime(isNewConversation);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <RecordFeedbackContext value={recordFeedback}>
        <Thread isNewConversation={isNewConversation} />
      </RecordFeedbackContext>
    </AssistantRuntimeProvider>
  );
}
