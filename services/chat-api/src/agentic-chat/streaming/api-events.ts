import {
  buildUrl,
  type ApiVersion,
  type SchemaOf,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import type { StoredMessage } from '../persistence/invokes.ts';
import type { AgentEvent } from './agent-events.ts';

// TODO: A placeholder that content designers haven't reviewed, matching the
// agent's own.
const INVOKE_FAILED_MESSAGE =
  'Sorry, something went wrong. Try sending your message again.';

// An event the API sends a client: the agent's, or one of the API's own.
export type ApiEvent =
  | AgentEvent
  | z.input<SchemaOf<'UserMessageUpdateEvent' | 'AssistantMessageUpdateEvent'>>;

type MessageAdded = Pick<StoredMessage, 'messageId' | 'addedAt'>;

export function userMessageAdded({
  messageId,
  addedAt,
}: MessageAdded): ApiEvent {
  return {
    type: 'updateEvent',
    updateType: 'userMessage',
    messageId,
    addedAt,
  };
}

export function assistantMessageAdded({
  messageId,
  addedAt,
}: MessageAdded): ApiEvent {
  return {
    type: 'updateEvent',
    updateType: 'assistantMessage',
    messageId,
    addedAt,
  };
}

export function feedbackUrlAdded(
  apiVersion: ApiVersion,
  conversationId: string,
  messageId: string,
): ApiEvent {
  return {
    type: 'updateEvent',
    updateType: 'assistantMessage',
    messageId,
    feedbackUrl: buildUrl('createFeedback', {
      apiVersion,
      conversationId,
      messageId,
    }),
  };
}

// The agent gives an invocation its id, so this is only for one that failed
// before the agent started it.
export function invokeStartedEvent(): ApiEvent {
  return { type: 'invokeStartedEvent', invokeId: crypto.randomUUID() };
}

export function invokeFailedEvent(): ApiEvent {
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

export function serverSentEvent(event: ApiEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}
