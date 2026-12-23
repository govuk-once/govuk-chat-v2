import type {
  AgentEvent,
  SchemaInfer,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { MessageBlock } from '../persistence/agentic-chat-store.ts';

type TextBlock = SchemaInfer<'TextBlock'>;

// A block of the message, in progress until its last event arrives. A text
// block's text grows with each delta, and a component block has none until
// it ends, as its ended event gives the whole block.
type MessageBlockEntry =
  | { status: 'inProgress'; block: TextBlock | undefined }
  | { status: 'complete'; block: MessageBlock };

/**
Builds the assistant message's blocks from the agent's events, so it can be
stored as it was streamed. Blocks are in the order they started, as a client
renders them in that order while they stream. A guardrail clearing the message
ends any block still streaming, so later events for one are ignored, as the
agent may already have sent them.
*/
// TODO: take the API version, so a text block is built in that version's
// shape, once CHAT-1404 decides whether blocks are checked against the
// version's schemas when stored, when served, or both.
export class AssistantMessageBuilder {
  // A Map keeps the order its entries were added in.
  private blocks = new Map<string, MessageBlockEntry>();
  private clearedBlockIds = new Set<string>();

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

  private checkComponentBlockInProgress(blockId: string): void {
    const entry = this.blocks.get(blockId);
    if (entry?.status !== 'inProgress' || entry.block !== undefined) {
      throw new Error(`Component block ${blockId} isn't in progress`);
    }
  }

  // Setting an existing key keeps its place in the Map's order.
  private complete(blockId: string, block: MessageBlock): void {
    this.blocks.set(blockId, { status: 'complete', block });
  }

  private clear(): void {
    for (const [blockId, entry] of this.blocks) {
      if (entry.status === 'inProgress') {
        this.clearedBlockIds.add(blockId);
      }
    }
    this.blocks.clear();
  }

  append(event: AgentEvent): void {
    if ('blockId' in event && this.clearedBlockIds.has(event.blockId)) {
      return;
    }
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
      // A snapshot's data may be incomplete, so the block is taken from its
      // ended event instead, but a snapshot still has to be for a block in
      // progress.
      case 'componentBlockSnapshotEvent': {
        this.checkComponentBlockInProgress(event.blockId);
        break;
      }
      case 'componentBlockEndedEvent': {
        const { blockId, block } = event;
        this.checkComponentBlockInProgress(blockId);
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
          this.clear();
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
