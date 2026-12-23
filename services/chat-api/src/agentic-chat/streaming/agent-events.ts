import {
  agentEventSchemas,
  type ApiVersion,
  type SchemaOf,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import { z } from 'zod';
import { logger } from '../../logging/logger.ts';

// An event as the agent sends it, once it's been checked against its schema.
// Keep in step with the events the spec registers as the agent's: an event
// left out still parses, but is typed as one of these.
export type AgentEvent = z.infer<
  SchemaOf<
    | 'InvokeStartedEvent'
    | 'InvokeSucceededEvent'
    | 'InvokeFailedEvent'
    | 'TextBlockStartedEvent'
    | 'TextBlockDeltaEvent'
    | 'TextBlockEndedEvent'
    | 'TextBlockEvent'
    | 'ComponentBlockStartedEvent'
    | 'ComponentBlockSnapshotEvent'
    | 'ComponentBlockEndedEvent'
    | 'ComponentBlockEvent'
    | 'GuardrailTriggeredUpdateEvent'
  >
>;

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

const schemasByVersion = new Map<ApiVersion, Map<string, z.ZodObject>>();

function schemasByKey(apiVersion: ApiVersion): Map<string, z.ZodObject> {
  let schemas = schemasByVersion.get(apiVersion);
  if (!schemas) {
    schemas = new Map(
      agentEventSchemas(apiVersion)
        .values()
        .map((schema) => [
          eventKey(
            literalValue(schema.shape.type),
            literalValue(schema.shape.updateType),
          ),
          schema,
        ]),
    );
    schemasByVersion.set(apiVersion, schemas);
  }
  return schemas;
}

function parseJsonObject(data: string): Record<string, unknown> {
  let event: unknown;
  try {
    event = JSON.parse(data);
  } catch {
    // JSON.parse's message quotes the text, which can hold the conversation.
    throw new Error('The agent sent an event that is not JSON');
  }
  if (typeof event !== 'object' || event === null || Array.isArray(event)) {
    throw new Error('The agent sent an event that is not an object');
  }
  return event as Record<string, unknown>;
}

// Checked against the schema for the version the client asked for, which is
// the version the agent's events are in. Returns nothing for an event the
// agent doesn't emit in that version, such as one only the API does, so it's
// dropped rather than reaching the client. Throws for one that's invalid,
// which ends the invocation, rather than storing or sending a message that
// isn't.
function parseAgentEvent(
  data: string,
  apiVersion: ApiVersion,
  logContext: Record<string, string>,
): AgentEvent | undefined {
  const event = parseJsonObject(data);
  const key = eventKey(event.type, event.updateType);
  const schema = schemasByKey(apiVersion).get(key);
  if (!schema) {
    logger.warn('Dropped an event the agent should not have sent', {
      eventKey: key,
      eventType: event.type,
      updateType: event.updateType,
      ...logContext,
    });
    return undefined;
  }

  const result = schema.safeParse(event);
  if (!result.success) {
    // Only where and how it's invalid, as Zod's messages can quote the input.
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')} (${issue.code})`,
    );
    throw new Error(`The agent sent an invalid ${key}: ${problems.join(', ')}`);
  }
  return result.data as AgentEvent;
}

/**
Reads the events the agent streams as Server-Sent Events, checking each one.
An event the agent doesn't emit in the requested version is dropped, and one
that's invalid throws.
*/
export async function* readAgentEvents(
  source: AsyncIterable<Uint8Array>,
  apiVersion: ApiVersion,
  // middy resets the logger's appended keys before it streams the body, so
  // anything logged from here has to carry its own context.
  logContext: Record<string, string>,
): AsyncGenerator<AgentEvent> {
  const textDecoder = new TextDecoder('utf-8');
  const parsedEvents: AgentEvent[] = [];
  const parser = createParser({
    onEvent: ({ data }: EventSourceMessage) => {
      const event = parseAgentEvent(data, apiVersion, logContext);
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
