import {
  AuiIf,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
} from '@assistant-ui/react';
import { StreamdownTextPrimitive } from '@assistant-ui/react-streamdown';
import { Feedback } from './feedback.tsx';
import {
  GUARDRAIL_TRIGGERED_PART,
  GuardrailNotice,
  hasGuardrailTriggered,
} from './guardrail-notice.tsx';

export function Thread({ isNewConversation }: { isNewConversation: boolean }) {
  return (
    <ThreadPrimitive.Root className="thread">
      <header className="thread-header">
        <form className="new-conversation" method="post" action="/api/chat/new">
          <button type="submit" className="new-conversation-button">
            New conversation
          </button>
        </form>
      </header>

      <ThreadPrimitive.Viewport className="thread-viewport">
        <AuiIf condition={(state) => isNewConversation && state.thread.isEmpty}>
          <p className="thread-welcome">
            Ask a question to start a conversation.
          </p>
        </AuiIf>

        <ThreadPrimitive.Messages
          components={{ UserMessage, AssistantMessage }}
        />

        <ThreadPrimitive.ViewportFooter className="thread-footer">
          <Composer />
        </ThreadPrimitive.ViewportFooter>
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
  );
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="message message-user">
      <div className="message-user-text">
        <MessagePrimitive.Parts />
      </div>
    </MessagePrimitive.Root>
  );
}

const ACTIVITY_NOTICES = {
  by_name: { [GUARDRAIL_TRIGGERED_PART]: GuardrailNotice },
};

// The guardrail's notice takes the place of the text the run streamed, which
// may be the answer it blocked.
function HiddenText() {
  return <></>;
}

function AssistantMessage() {
  const isBlocked = useAuiState((state) =>
    hasGuardrailTriggered(state.message.content),
  );
  return (
    <MessagePrimitive.Root className="message message-assistant">
      <MessagePrimitive.Parts
        components={{
          Text: isBlocked ? HiddenText : MarkdownText,
          data: ACTIVITY_NOTICES,
        }}
      />
      <AuiIf
        condition={(state) =>
          state.thread.isRunning && state.message.content.length === 0
        }
      >
        <p className="message-thinking">Thinking…</p>
      </AuiIf>
      <MessagePrimitive.Error>
        <ErrorPrimitive.Root className="message-error">
          <ErrorPrimitive.Message />
        </ErrorPrimitive.Root>
      </MessagePrimitive.Error>
      {/* The Chat API stores an answer as its run finishes, so feedback is
          only offered on complete answers. */}
      <AuiIf condition={(state) => state.message.status?.type === 'complete'}>
        <Feedback />
      </AuiIf>
    </MessagePrimitive.Root>
  );
}

function MarkdownText() {
  // Streamdown's link safety renders links as buttons that open a
  // Tailwind-styled confirmation modal, which is invisible here without
  // Tailwind, so links render as ordinary anchors instead.
  return (
    <StreamdownTextPrimitive
      mode="streaming"
      smooth
      linkSafety={{ enabled: false }}
      containerClassName="message-text"
    />
  );
}

function Composer() {
  return (
    <ComposerPrimitive.Root className="composer">
      <ComposerPrimitive.Input
        className="composer-input"
        placeholder="Send a message"
        aria-label="Message"
        rows={1}
        autoFocus
      />
      <AuiIf condition={(state) => !state.thread.isRunning}>
        <ComposerPrimitive.Send className="composer-button">
          Send
        </ComposerPrimitive.Send>
      </AuiIf>
      <AuiIf condition={(state) => state.thread.isRunning}>
        <ComposerPrimitive.Cancel className="composer-button">
          Stop
        </ComposerPrimitive.Cancel>
      </AuiIf>
    </ComposerPrimitive.Root>
  );
}
