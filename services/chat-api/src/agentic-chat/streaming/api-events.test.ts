import { describe, expect, it } from 'vitest';
import {
  apiEventSchemas,
  DEFAULT_API_VERSION,
} from '@govuk-chat-v2/agentic-chat-api-spec';
import {
  assistantMessageAdded,
  feedbackUrlAdded,
  invokeFailedEvent,
  invokeStartedEvent,
  serverSentEvent,
  userMessageAdded,
  type ApiEvent,
} from './api-events.ts';

const MESSAGE = {
  messageId: crypto.randomUUID(),
  addedAt: '2026-12-18T12:00:00.000Z',
};

describe("the API's own events", () => {
  it.each<[string, ApiEvent]>([
    ['userMessageAdded', userMessageAdded(MESSAGE)],
    ['assistantMessageAdded', assistantMessageAdded(MESSAGE)],
    [
      'feedbackUrlAdded',
      feedbackUrlAdded(
        DEFAULT_API_VERSION,
        crypto.randomUUID(),
        MESSAGE.messageId,
      ),
    ],
    ['invokeStartedEvent', invokeStartedEvent()],
    ['invokeFailedEvent', invokeFailedEvent()],
  ])('builds %s as an event the API emits', (_case, event) => {
    const schemas = apiEventSchemas(DEFAULT_API_VERSION).values().toArray();

    expect(schemas.some((schema) => schema.safeParse(event).success)).toBe(
      true,
    );
  });
});

describe('serverSentEvent', () => {
  it('names the event by its type', () => {
    expect(serverSentEvent(invokeStartedEvent())).toMatch(
      /^event: invokeStartedEvent\ndata: /,
    );
  });
});
