import {
  agentEventSchemas,
  apiEventSchemas,
  DEFAULT_API_VERSION,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { z } from 'zod';

// TODO: the spec's lookups type every schema as unknown, so the blocks and
// events the demo reads are declared by hand. Use the spec's types once #620
// types schemas by name.
export interface TextContent {
  type: 'textContent';
  text: string;
  format: 'markdown' | 'plain';
}

export interface TextBlock {
  id: string;
  type: 'textBlock';
  content: TextContent;
}

export interface FallbackBlock {
  id: string;
  type: 'fallbackBlock';
  content: TextContent;
}

export interface ComponentBlock {
  id: string;
  type: 'componentBlock';
  componentBlockType: string;
  data: Record<string, unknown>;
  fallbackContent?: TextContent;
}

export type Block = TextBlock | FallbackBlock | ComponentBlock;

export type ConversationEvent =
  | { type: 'invokeStartedEvent' }
  | { type: 'invokeSucceededEvent' }
  | { type: 'invokeFailedEvent'; content?: TextContent }
  | {
      type: 'textBlockStartedEvent';
      blockId: string;
      format: TextContent['format'];
    }
  | { type: 'textBlockDeltaEvent'; blockId: string; delta: string }
  | { type: 'textBlockEndedEvent'; blockId: string }
  | { type: 'textBlockEvent'; block: TextBlock }
  | {
      type: 'componentBlockStartedEvent';
      blockId: string;
      componentBlockType: string;
    }
  | {
      type: 'componentBlockSnapshotEvent';
      blockId: string;
      data: Record<string, unknown>;
    }
  | { type: 'componentBlockEndedEvent'; blockId: string; block: ComponentBlock }
  | { type: 'componentBlockEvent'; block: ComponentBlock }
  | { type: 'updateEvent'; updateType: 'userMessage'; messageId: string }
  | {
      type: 'updateEvent';
      updateType: 'assistantMessage';
      messageId: string;
      feedbackUrl?: string;
    }
  | {
      type: 'updateEvent';
      updateType: 'guardrailTriggered';
      clearAssistantMessage?: boolean;
    };

// Several updates share the type updateEvent, so an event is identified by
// its updateType too, where it has one.
function eventKey(type: unknown, updateType: unknown): string {
  return updateType === undefined
    ? String(type)
    : `${String(type)}:${String(updateType)}`;
}

function literalValue(schema: unknown): unknown {
  return schema instanceof z.ZodLiteral ? schema.value : undefined;
}

// The client receives what both the agent and the API emit.
const schemasByKey = new Map(
  [
    ...agentEventSchemas(DEFAULT_API_VERSION).values(),
    ...apiEventSchemas(DEFAULT_API_VERSION).values(),
  ].map((schema) => [
    eventKey(
      literalValue(schema.shape.type),
      literalValue(schema.shape.updateType),
    ),
    schema,
  ]),
);

const eventEnvelopeSchema = z.looseObject({
  type: z.string(),
  updateType: z.string().optional(),
});

/**
Reads an event from the data of a Server-Sent Event, checked against its
schema. Returns nothing for an event the version doesn't define, so a newer
API can add events without breaking the demo. Throws for one that's invalid.
*/
export function parseConversationEvent(
  data: string,
): ConversationEvent | undefined {
  const envelope = eventEnvelopeSchema.parse(JSON.parse(data));
  const key = eventKey(envelope.type, envelope.updateType);
  const schema = schemasByKey.get(key);
  if (!schema) {
    return undefined;
  }

  const result = schema.safeParse(envelope);
  if (!result.success) {
    throw new Error(`The Chat API sent an invalid ${key}`);
  }
  return result.data as ConversationEvent;
}

export async function* readConversationEvents(
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
): AsyncGenerator<ConversationEvent> {
  const messages = body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream());

  for await (const message of messages) {
    const event = parseConversationEvent(message.data);
    if (event) {
      yield event;
    }
  }
}
