import {
  getAgentEventSchema,
  type AgentEvent,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import { createParser, type EventSourceMessage } from 'eventsource-parser';
import type { z } from 'zod';
import { logger } from '../../logging/logger.ts';

// Several updates share the type updateEvent, so an event is identified by
// its updateType too, where it has one.
function eventKey(type: unknown, updateType: unknown): string {
  return updateType === undefined
    ? String(type)
    : `${String(type)}:${String(updateType)}`;
}

// The agent's events are a discriminated union, so an event it doesn't have,
// by type or updateType, fails as one issue naming the discriminator, at its
// top-level path, with no option's errors, in Zod 4.6.7. A union nested in a
// known event, such as a block's, fails the same way at a deeper path, so
// that event is invalid rather than unknown:
// https://github.com/colinhacks/zod/blob/v4.6.7/packages/zod/src/v4/core/schemas.ts
function isUnknownEvent(error: z.ZodError): boolean {
  const [issue, ...otherIssues] = error.issues;
  return (
    otherIssues.length === 0 &&
    issue?.code === 'invalid_union' &&
    issue.discriminator !== undefined &&
    issue.errors.length === 0 &&
    issue.path.length === 1 &&
    issue.path[0] === issue.discriminator
  );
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
  const result = getAgentEventSchema(apiVersion).safeParse(event);
  if (result.success) {
    return result.data;
  }

  const key = eventKey(event.type, event.updateType);
  if (isUnknownEvent(result.error)) {
    logger.warn('Dropped an event the agent should not have sent', {
      eventKey: key,
      eventType: event.type,
      updateType: event.updateType,
      ...logContext,
    });
    return undefined;
  }

  // Only where and how it's invalid, as Zod's messages can quote the input.
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join('.')} (${issue.code})`,
  );
  throw new Error(`The agent sent an invalid ${key}: ${problems.join(', ')}`);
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
