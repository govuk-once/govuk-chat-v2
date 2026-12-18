import type { StoredBlock } from '../persistence/conversation-store.ts';
import type { AgentEvent } from './agent-events.ts';

// The fields of the events the builder reads, which parseAgentEvent has
// already checked against their schemas.
interface BlockStreamEvent extends AgentEvent {
  blockId: string;
}

interface TextBlockStartedEvent extends BlockStreamEvent {
  format: string;
}

interface TextBlockDeltaEvent extends BlockStreamEvent {
  delta: string;
}

interface ComponentBlockEndedEvent extends BlockStreamEvent {
  block: StoredBlock;
}

interface WholeBlockEvent extends AgentEvent {
  block: StoredBlock;
}

interface GuardrailTriggeredUpdateEvent extends AgentEvent {
  clearAssistantMessage?: boolean;
}

type BlockInProgress =
  | { kind: 'text'; format: string; parts: string[]; isEnded: boolean }
  | { kind: 'component'; block?: StoredBlock }
  | { kind: 'whole'; block: StoredBlock };

function toBlock(blockId: string, block: BlockInProgress): StoredBlock {
  switch (block.kind) {
    case 'text': {
      if (!block.isEnded) {
        throw new Error(`Text block ${blockId} didn't end`);
      }
      return {
        id: blockId,
        type: 'textBlock',
        content: {
          type: 'textContent',
          text: block.parts.join(''),
          format: block.format,
        },
      };
    }
    case 'component': {
      if (!block.block) {
        throw new Error(`Component block ${blockId} didn't end`);
      }
      return block.block;
    }
    case 'whole': {
      return block.block;
    }
  }
}

/**
Builds the assistant message's blocks from the agent's events, so it can be
stored as it was streamed. Blocks are in the order they started, as a client
renders them in that order while they stream.
*/
export class AssistantMessageBuilder {
  // A Map keeps the order its entries were added in.
  private blocks = new Map<string, BlockInProgress>();

  private applyUpdate(event: AgentEvent): void {
    // The guardrail blocked what the assistant said so far, so it's never
    // stored, just as the client clears it.
    if (
      event.updateType === 'guardrailTriggered' &&
      (event as GuardrailTriggeredUpdateEvent).clearAssistantMessage
    ) {
      this.blocks.clear();
    }
  }

  private start(blockId: string, block: BlockInProgress): void {
    if (this.blocks.has(blockId)) {
      throw new Error(`Block ${blockId} has already started`);
    }
    this.blocks.set(blockId, block);
  }

  private openTextBlock(
    blockId: string,
  ): Extract<BlockInProgress, { kind: 'text' }> {
    const block = this.blocks.get(blockId);
    if (block?.kind !== 'text' || block.isEnded) {
      throw new Error(`Text block ${blockId} isn't streaming`);
    }
    return block;
  }

  process(event: AgentEvent): void {
    switch (event.type) {
      case 'textBlockStartedEvent': {
        const { blockId, format } = event as TextBlockStartedEvent;
        this.start(blockId, {
          kind: 'text',
          format,
          parts: [],
          isEnded: false,
        });
        break;
      }
      case 'textBlockDeltaEvent': {
        const { blockId, delta } = event as TextBlockDeltaEvent;
        this.openTextBlock(blockId).parts.push(delta);
        break;
      }
      case 'textBlockEndedEvent': {
        const { blockId } = event as BlockStreamEvent;
        this.openTextBlock(blockId).isEnded = true;
        break;
      }
      case 'componentBlockStartedEvent': {
        const { blockId } = event as BlockStreamEvent;
        this.start(blockId, { kind: 'component' });
        break;
      }
      case 'componentBlockEndedEvent': {
        const { blockId, block } = event as ComponentBlockEndedEvent;
        const started = this.blocks.get(blockId);
        if (started?.kind !== 'component' || started.block) {
          throw new Error(`Component block ${blockId} isn't streaming`);
        }
        started.block = block;
        break;
      }
      case 'textBlockEvent':
      case 'componentBlockEvent': {
        const { block } = event as WholeBlockEvent;
        this.start(block.id, { kind: 'whole', block });
        break;
      }
      case 'updateEvent': {
        this.applyUpdate(event);
        break;
      }
    }
  }

  // Throws if the message isn't complete, so an incomplete one is never
  // stored.
  build(): StoredBlock[] {
    if (this.blocks.size === 0) {
      throw new Error('The agent finished without a block');
    }
    return [...this.blocks].map(([blockId, block]) => toBlock(blockId, block));
  }
}
