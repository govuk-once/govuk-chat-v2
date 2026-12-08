import {
  EventType,
  type ActivitySnapshotEvent,
  type BaseEvent,
} from '@ag-ui/core';
import type { AssistantTurnMessages } from '../schemas/turn-messages.ts';

type ActivityMessage = Extract<
  AssistantTurnMessages[number],
  { role: 'activity' }
>;

export interface AccumulatedAssistantTurn {
  firstOutputAt: string;
  messages: AssistantTurnMessages;
}

export class MessageAccumulator {
  private parts: string[] = [];
  private messageCount = 0;
  private lastMessageId: string | undefined;
  private activities: ActivityMessage[] = [];
  private firstOutputAt: string | undefined;

  process(event: BaseEvent): void {
    switch (event.type) {
      case EventType.TEXT_MESSAGE_START: {
        if (this.messageCount > 0) {
          this.parts.push('\n\n');
        }
        this.messageCount++;
        this.firstOutputAt ??= new Date().toISOString();
        this.lastMessageId = (
          event as BaseEvent & { messageId: string }
        ).messageId;
        break;
      }
      case EventType.TEXT_MESSAGE_CONTENT: {
        const { delta } = event as BaseEvent & { delta: string };
        this.parts.push(delta);
        break;
      }
      case EventType.ACTIVITY_SNAPSHOT: {
        const { messageId, activityType, content } =
          event as ActivitySnapshotEvent;
        this.activities.push({
          id: messageId,
          role: 'activity',
          activityType,
          content,
        });
        break;
      }
    }
  }

  getContent(): string {
    return this.parts.join('');
  }

  // The run's text messages are stored as one, under the id of the last,
  // which is the one a client streaming several shows their text in. Its
  // activities follow it, as a client loading the thread shows each activity
  // on the nearest assistant message before it.
  getAssistantTurn(): AccumulatedAssistantTurn | undefined {
    if (!this.lastMessageId || !this.firstOutputAt) {
      return undefined;
    }
    return {
      firstOutputAt: this.firstOutputAt,
      messages: [
        {
          id: this.lastMessageId,
          role: 'assistant',
          content: this.getContent(),
        },
        ...this.activities,
      ],
    };
  }
}
