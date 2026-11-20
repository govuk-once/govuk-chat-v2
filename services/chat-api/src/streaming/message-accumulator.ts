import { EventType, type BaseEvent } from '@ag-ui/core';
import type { AssistantTurnMessages } from '../schemas/turn-messages.ts';

export interface AccumulatedAssistantTurn {
  firstOutputAt: string;
  messages: [AssistantTurnMessages[number]];
}

export class MessageAccumulator {
  private parts: string[] = [];
  private messageCount = 0;
  private lastMessageId: string | undefined;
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
    }
  }

  getContent(): string {
    return this.parts.join('');
  }

  // The run's text messages are stored as one, under the id of the last,
  // which is the one a client streaming several shows the answer in.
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
      ],
    };
  }
}
