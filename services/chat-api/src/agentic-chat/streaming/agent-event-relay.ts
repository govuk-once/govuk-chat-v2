import {
  buildUrl,
  type ApiVersion,
  type SchemaOf,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import type { z } from 'zod';
import { logger } from '../../logging/logger.ts';
import type { StoredMessage } from '../persistence/invokes.ts';
import { AssistantMessageBuilder } from './assistant-message-builder.ts';
import { parseAgentEvent, type AgentEvent } from './agent-events.ts';

// TODO: A placeholder that content designers haven't reviewed, matching the
// agent's own.
const INVOKE_FAILED_MESSAGE =
  'Sorry, something went wrong. Try sending your message again.';

// An event the API sends a client: the agent's, or one of the API's own.
export type ApiEvent =
  | AgentEvent
  | z.input<SchemaOf<'UserMessageUpdateEvent' | 'AssistantMessageUpdateEvent'>>;

export interface RelayAgentEventsParameters {
  source: AsyncIterable<Uint8Array>;
  apiVersion: ApiVersion;
  conversationId: string;
  userMessage: { messageId: string; addedAt: string };
  storeMessages: (assistantMessage: StoredMessage) => Promise<void>;
  releaseConversation: () => Promise<void>;
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  logContext: Record<string, string>;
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

function invokeFailedEvent(): ApiEvent {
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
Relays the agent's events, for the handler to stream to the client, adding
the updates only the API can give, such as the messages' ids. It calls exactly
one of its callbacks, once: storeMessages when the agent succeeds, before the
client is told, or releaseConversation for any failure, including the client
going away.

The 200 has already gone by the time this runs, so middy can't turn an error
into a response. It catches its own errors, ends the stream with
invokeFailedEvent and releases the conversation, rather than rethrowing.
*/
export async function* relayAgentEvents({
  source,
  apiVersion,
  conversationId,
  userMessage,
  storeMessages,
  releaseConversation,
  logContext,
}: RelayAgentEventsParameters): AsyncGenerator<ApiEvent> {
  const assistantMessageId = crypto.randomUUID();
  const builder = new AssistantMessageBuilder();
  let assistantMessageAddedAt: string | undefined;
  let isConversationSettled = false;

  async function releaseAfterFailure(): Promise<void> {
    isConversationSettled = true;
    try {
      await releaseConversation();
    } catch (error) {
      logger.error(
        'Releasing the conversation after a failed invocation failed',
        {
          error,
          ...logContext,
        },
      );
    }
  }

  // Whether the invocation goes on after an event, or the event ended it.
  type EventOutcome = 'continue' | 'stop';

  // Relays one event, and any the API adds for it.
  async function* relayEvent(
    event: AgentEvent,
  ): AsyncGenerator<ApiEvent, EventOutcome> {
    if (
      (assistantMessageAddedAt === undefined) !==
      (event.type === 'invokeStartedEvent')
    ) {
      throw new Error(`The agent sent ${event.type} out of order`);
    }

    if (event.type === 'invokeStartedEvent') {
      assistantMessageAddedAt = new Date().toISOString();
      yield event;
      yield {
        type: 'updateEvent',
        updateType: 'userMessage',
        ...userMessage,
      };
      yield {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
        addedAt: assistantMessageAddedAt,
      };
      return 'continue';
    }

    if (event.type === 'invokeSucceededEvent') {
      await storeMessages({
        messageId: assistantMessageId,
        addedAt: assistantMessageAddedAt!,
        blocks: builder.build(),
      });
      isConversationSettled = true;
      yield {
        type: 'updateEvent',
        updateType: 'assistantMessage',
        messageId: assistantMessageId,
        feedbackUrl: buildUrl('createFeedback', {
          apiVersion,
          conversationId,
          messageId: assistantMessageId,
        }),
      };
      yield event;
      return 'stop';
    }

    if (event.type === 'invokeFailedEvent') {
      await releaseAfterFailure();
      yield event;
      return 'stop';
    }

    builder.process(event);
    yield event;
    return 'continue';
  }

  try {
    for await (const event of agentEvents(source, apiVersion)) {
      if ((yield* relayEvent(event)) === 'stop') {
        return;
      }
    }
    throw new Error('The agent ended the stream without an outcome');
  } catch (error) {
    logger.error("Relaying the agent's events failed", {
      error,
      ...logContext,
    });
    await releaseAfterFailure();

    // A stream always opens with invokeStartedEvent. The agent gives the
    // invocation its id, so one it never started is given one here.
    if (assistantMessageAddedAt === undefined) {
      yield {
        type: 'invokeStartedEvent',
        invokeId: crypto.randomUUID(),
      };
    }
    yield invokeFailedEvent();
  } finally {
    if (!isConversationSettled) {
      await releaseAfterFailure();
    }
  }
}
