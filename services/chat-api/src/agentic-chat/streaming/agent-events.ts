import {
  apiSpecs,
  type AgentEvent,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import { logger } from '../../logging/logger.ts';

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

// The event's own type or updateType matched none of the version's agent
// events, rather than an event of a known type being invalid.
function isUnknownEvent(error: z.ZodError): boolean {
  return error.issues.some(
    (issue) =>
      issue.code === 'invalid_union' &&
      issue.discriminator !== undefined &&
      issue.path.join('.') === issue.discriminator,
  );
}

/**
Reads an event the agent sent, as the data of a Server-Sent Event. It's
checked against the schema for the version the client asked for, which is the
version the agent's events are in. Returns nothing for an event the agent
doesn't emit in that version, such as one only the API does, so it's dropped
rather than reaching the client. Throws for one that's invalid, which ends the
invocation, rather than storing or sending a message that isn't.
*/
export function parseAgentEvent(
  data: string,
  apiVersion: ApiVersion,
): AgentEvent | undefined {
  const event = parseJsonObject(data);
  const result = apiSpecs[apiVersion].agentEvent.safeParse(event);
  if (result.success) {
    return result.data;
  }
  if (isUnknownEvent(result.error)) {
    logger.warn('Dropped an event the agent should not have sent', {
      eventType: event.type,
      updateType: event.updateType,
    });
    return undefined;
  }

  // Only where and how it's invalid, as Zod's messages can quote the input.
  const problems = result.error.issues.map(
    (issue) => `${issue.path.join('.')} (${issue.code})`,
  );
  throw new Error(
    `The agent sent an invalid ${String(event.type)}: ${problems.join(', ')}`,
  );
}
