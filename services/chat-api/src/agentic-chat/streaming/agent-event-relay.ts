import {
  buildUrl,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import { logger } from '../../logging/logger.ts';
import type { StoredMessage } from '../persistence/invokes.ts';
import { AssistantMessageBuilder } from './assistant-message-builder.ts';
import { parseAgentEvent, type AgentEvent } from './agent-events.ts';

// TODO: A placeholder that content designers haven't reviewed, matching the
// agent's own.
const INVOKE_FAILED_MESSAGE =
  'Sorry, something went wrong. Try sending your message again.';

interface StreamEvent {
  type: string;
  [field: string]: unknown;
}

export interface RelayAgentEventsParameters {
  source: AsyncIterable<Uint8Array>;
  apiVersion: ApiVersion;
  conversationId: string;
  userMessage: Pick<StoredMessage, 'messageId' | 'addedAt'>;
  assistantMessageId: string;
  onSucceeded: (assistantMessage: StoredMessage) => Promise<void>;
  onFailed: () => Promise<void>;
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  logContext: Record<string, string>;
}

function serverSentEvent(event: StreamEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

async function* agentEvents(
  source: AsyncIterable<Uint8Array>,
  apiVersion: ApiVersion,
): AsyncGenerator<AgentEvent> {
  const textDecoder = new TextDecoder('utf-8');
  const parsedEvents: AgentEvent[] = [];
  const parser = createParser({
    onEvent: ({ data }: EventSourceMessage) => {
      const event = parseAgentEvent(data, apiVersion);
      if (event) {
        parsedEvents.push(event);
      }
    },
  });

  for await (const chunk of source) {
    parser.feed(textDecoder.decode(chunk, { stream: true }));
    yield* parsedEvents.splice(0);
  }
}

function invokeFailedEvent(): StreamEvent {
  return {
    type: 'invokeFailedEvent',
    reason: 'Agent invocation error',
    content: {
      type: 'textContent',
      text: INVOKE_FAILED_MESSAGE,
      format: 'plain',
    },
  };
}

/**
Relays the agent's events to the client, adding the updates only the API
can give, such as the messages' ids, and stores the messages when the agent
succeeds. It reports the outcome exactly once: onSucceeded once the messages
are complete, or onFailed for any failure, including the client going away.

The 200 has already gone by the time this runs, so middy can't turn an error
into a response. It catches its own errors, ends the stream with
invokeFailedEvent and reports the failure, rather than rethrowing.
*/
export async function* relayAgentEvents({
  source,
  apiVersion,
  conversationId,
  userMessage,
  assistantMessageId,
  onSucceeded,
  onFailed,
  logContext,
}: RelayAgentEventsParameters): AsyncGenerator<string> {
  const builder = new AssistantMessageBuilder();
  let assistantMessageAddedAt: string | undefined;
  let isOutcomeReported = false;

  async function reportFailed(): Promise<void> {
    isOutcomeReported = true;
    try {
      await onFailed();
    } catch (error) {
      logger.error('Reporting a failed invocation failed', {
        error,
        ...logContext,
      });
    }
  }

  // Relays one event, and any the API adds for it, returning whether it
  // ended the invocation.
  async function* relayEvent(
    event: AgentEvent,
  ): AsyncGenerator<string, boolean> {
    if (
      (assistantMessageAddedAt === undefined) !==
      (event.type === 'invokeStartedEvent')
    ) {
      throw new Error(`The agent sent ${event.type} out of order`);
    }

    if (event.type === 'invokeStartedEvent') {
      assistantMessageAddedAt = new Date().toISOString();
      yield serverSentEvent(event);
      yield serverSentEvent({
        type: 'updateEvent',
        updateType: 'userMessage',
        ...userMessage,
      });
      yield serverSentEvent({
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
        addedAt: assistantMessageAddedAt,
      });
      return false;
    }

    if (event.type === 'invokeSucceededEvent') {
      await onSucceeded({
        messageId: assistantMessageId,
        addedAt: assistantMessageAddedAt!,
        blocks: builder.build(),
      });
      isOutcomeReported = true;
      yield serverSentEvent({
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
        feedbackUrl: buildUrl('createFeedback', {
          apiVersion,
          conversationId,
          messageId: assistantMessageId,
        }),
      });
      yield serverSentEvent(event);
      return true;
    }

    if (event.type === 'invokeFailedEvent') {
      await reportFailed();
      yield serverSentEvent(event);
      return true;
    }

    builder.process(event);
    yield serverSentEvent(event);
    return false;
  }

  try {
    for await (const event of agentEvents(source, apiVersion)) {
      if (yield* relayEvent(event)) {
        return;
      }
    }
    throw new Error('The agent ended the stream without an outcome');
  } catch (error) {
    logger.error("Relaying the agent's events failed", {
      error,
      ...logContext,
    });
    await reportFailed();

    // A stream always opens with invokeStartedEvent. The agent gives the
    // invocation its id, so one it never started is given one here.
    if (assistantMessageAddedAt === undefined) {
      yield serverSentEvent({
        type: 'invokeStartedEvent',
        invokeId: crypto.randomUUID(),
      });
    }
    yield serverSentEvent(invokeFailedEvent());
  } finally {
    if (!isOutcomeReported) {
      await reportFailed();
    }
  }
}
