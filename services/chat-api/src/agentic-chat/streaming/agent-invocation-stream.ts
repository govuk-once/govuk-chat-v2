import type { ApiVersion } from '@govuk-chat-v2/agentic-chat-api-spec';
import { logger } from '../../logging/logger.ts';
import {
  finishInvoke,
  releaseInvoke,
  type InvokeKey,
  type StoredMessage,
} from '../persistence/invokes.ts';
import { readAgentEvents, type AgentEvent } from './agent-events.ts';
import {
  assistantMessageAdded,
  feedbackUrlAdded,
  invokeFailedEvent,
  invokeStartedEvent,
  serverSentEvent,
  userMessageAdded,
  type ApiEvent,
} from './api-events.ts';
import { AssistantMessageBuilder } from './assistant-message-builder.ts';

export interface AgentInvocationStreamParameters {
  apiVersion: ApiVersion;
  key: InvokeKey;
  userMessage: StoredMessage;
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  logContext: Record<string, string>;
}

// Settled once the conversation's claim is finished or released.
type Phase = 'awaitingStart' | 'streaming' | 'settled';

/**
Streams an invocation of the agent to the client, adding the updates only the
API can give, such as the messages' ids. It settles the conversation's claim
before telling the client the outcome: it stores the messages when the agent
succeeds, and releases the conversation for any failure, including the client
going away.
*/
export class AgentInvocationStream {
  private readonly parameters: AgentInvocationStreamParameters;
  private readonly assistantMessageId = crypto.randomUUID();
  private readonly assistantMessage = new AssistantMessageBuilder();
  private assistantMessageAddedAt: string | undefined;
  private phase: Phase = 'awaitingStart';

  constructor(parameters: AgentInvocationStreamParameters) {
    this.parameters = parameters;
  }

  // The events to send the client for one of the agent's.
  private async handleAgentEvent(event: AgentEvent): Promise<ApiEvent[]> {
    this.checkOrder(event);
    switch (event.type) {
      case 'invokeStartedEvent': {
        return this.start(event);
      }
      case 'invokeSucceededEvent': {
        return this.succeed(event);
      }
      case 'invokeFailedEvent': {
        await this.releaseLock();
        return [event];
      }
      default: {
        this.assistantMessage.append(event);
        return [event];
      }
    }
  }

  private checkOrder({ type }: AgentEvent): void {
    const isStart = type === 'invokeStartedEvent';
    if (!isStart && this.phase === 'awaitingStart') {
      throw new Error(`The agent sent ${type} before invokeStartedEvent`);
    }
    if (isStart && this.phase === 'streaming') {
      throw new Error('The agent sent invokeStartedEvent twice');
    }
  }

  private start(event: AgentEvent): ApiEvent[] {
    this.phase = 'streaming';
    this.assistantMessageAddedAt = new Date().toISOString();
    return [
      event,
      userMessageAdded(this.parameters.userMessage),
      assistantMessageAdded({
        messageId: this.assistantMessageId,
        addedAt: this.assistantMessageAddedAt,
      }),
    ];
  }

  private async succeed(event: AgentEvent): Promise<ApiEvent[]> {
    await this.persistMessages();
    const { apiVersion, key } = this.parameters;
    return [
      feedbackUrlAdded(apiVersion, key.conversationId, this.assistantMessageId),
      event,
    ];
  }

  private async persistMessages(): Promise<void> {
    const { key, userMessage } = this.parameters;
    await finishInvoke(key, {
      userMessage,
      assistantMessage: {
        messageId: this.assistantMessageId,
        addedAt: this.assistantMessageAddedAt!,
        blocks: this.assistantMessage.build(),
      },
    });
    this.phase = 'settled';
  }

  // Releases the conversation before the client is told, so it can send its
  // message again straight away. A stream always opens with
  // invokeStartedEvent, so one the agent never started opens with the API's.
  private async fail(): Promise<ApiEvent[]> {
    const hasStarted = this.phase !== 'awaitingStart';
    await this.releaseLock();
    return hasStarted
      ? [invokeFailedEvent()]
      : [invokeStartedEvent(), invokeFailedEvent()];
  }

  // The 200 has already gone by the time this runs, so middy can't turn an
  // error into a response. It ends the stream with invokeFailedEvent instead.
  async *responseEvents(
    source: AsyncIterable<Uint8Array>,
  ): AsyncGenerator<string> {
    const { apiVersion, logContext } = this.parameters;
    const agentEvents = readAgentEvents(source, apiVersion, logContext);
    try {
      for await (const agentEvent of agentEvents) {
        const events = await this.handleAgentEvent(agentEvent);
        for (const event of events) {
          yield serverSentEvent(event);
        }
        if (this.phase === 'settled') {
          return;
        }
      }
      throw new Error('The agent ended the stream without an outcome');
    } catch (error) {
      logger.error('Streaming the agent invocation failed', {
        error,
        ...logContext,
      });
      const failureEvents = await this.fail();
      for (const event of failureEvents) {
        yield serverSentEvent(event);
      }
    } finally {
      // Only the client going away leaves the stream unsettled here.
      if (this.phase !== 'settled') {
        await this.releaseLock();
      }
    }
  }

  // Logs rather than throws, as a failure to release leaves the lock to
  // expire, and it's called when the invocation has already failed.
  async releaseLock(): Promise<void> {
    this.phase = 'settled';
    try {
      await releaseInvoke(this.parameters.key);
    } catch (error) {
      logger.error('Releasing the conversation failed', {
        error,
        ...this.parameters.logContext,
      });
    }
  }
}
