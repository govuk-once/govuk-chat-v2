import type {
  AgentEvent,
  SchemaOf,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import type { MessageBlock } from '../persistence/agentic-chat-store.ts';

type TextBlock = z.infer<SchemaOf<'TextBlock'>>;

// A block of the message, in progress until its last event arrives. A text
// block's text grows with each delta, and a component block has none until
// it ends, as its ended event gives the whole block.
type MessageBlockEntry =
  | { status: 'inProgress'; block: TextBlock | undefined }
  | { status: 'complete'; block: MessageBlock };

/**
Builds the assistant message's blocks from the agent's events, so it can be
stored as it was streamed. Blocks are in the order they started, as a client
renders them in that order while they stream.
*/
export class AssistantMessageBuilder {
  // A Map keeps the order its entries were added in.
  private blocks = new Map<string, MessageBlockEntry>();

  private start(blockId: string, entry: MessageBlockEntry): void {
    if (this.blocks.has(blockId)) {
      throw new Error(`Block ${blockId} has already started`);
    }
    this.blocks.set(blockId, entry);
  }

  private textBlockInProgress(blockId: string): TextBlock {
    const entry = this.blocks.get(blockId);
    if (entry?.status !== 'inProgress' || entry.block === undefined) {
      throw new Error(`Text block ${blockId} isn't in progress`);
    }
    return entry.block;
  }

  // Setting an existing key keeps its place in the Map's order.
  private complete(blockId: string, block: MessageBlock): void {
    this.blocks.set(blockId, { status: 'complete', block });
  }

  process(event: AgentEvent): void {
    switch (event.type) {
      case 'textBlockStartedEvent': {
        const { blockId, format } = event;
        this.start(blockId, {
          status: 'inProgress',
          block: {
            id: blockId,
            type: 'textBlock',
            content: { type: 'textContent', text: '', format },
          },
        });
        break;
      }
      case 'textBlockDeltaEvent': {
        const { blockId, delta } = event;
        this.textBlockInProgress(blockId).content.text += delta;
        break;
      }
      case 'textBlockEndedEvent': {
        const { blockId } = event;
        this.complete(blockId, this.textBlockInProgress(blockId));
        break;
      }
      case 'componentBlockStartedEvent': {
        const { blockId } = event;
        this.start(blockId, { status: 'inProgress', block: undefined });
        break;
      }
      case 'componentBlockEndedEvent': {
        const { blockId, block } = event;
        const entry = this.blocks.get(blockId);
        if (entry?.status !== 'inProgress' || entry.block !== undefined) {
          throw new Error(`Component block ${blockId} isn't in progress`);
        }
        this.complete(blockId, block);
        break;
      }
      case 'textBlockEvent':
      case 'componentBlockEvent': {
        const { block } = event;
        this.start(block.id, { status: 'complete', block });
        break;
      }
      case 'updateEvent': {
        // The guardrail blocked what the assistant said so far, so it's
        // never stored, just as the client clears it.
        if (event.clearAssistantMessage) {
          this.blocks.clear();
        }
        break;
      }
    }
  }

  // Throws if the message isn't complete, so an incomplete one is never
  // stored.
  build(): MessageBlock[] {
    if (this.blocks.size === 0) {
      throw new Error('The agent finished without a block');
    }
    return [...this.blocks].map(([blockId, entry]) => {
      if (entry.status !== 'complete') {
        throw new Error(`Block ${blockId} didn't end`);
      }
      return entry.block;
    });
  }
}
