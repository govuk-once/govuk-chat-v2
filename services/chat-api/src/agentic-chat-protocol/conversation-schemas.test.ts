import { describe, expect, it } from 'vitest';
import {
  conversationSchemasFor,
  type ConversationRepresentation,
} from './conversation-schemas.ts';

const FIRST_MESSAGE_AT = '2026-12-14T09:00:00.000Z';

const REPRESENTATION: ConversationRepresentation = {
  id: crypto.randomUUID(),
  type: 'conversation',
  firstMessageAt: FIRST_MESSAGE_AT,
  // eslint-disable-next-line unicorn/no-null -- the contract sends null for a conversation without messages
  lastMessageAt: null,
  messagesUrl: '/agentic-chat/conversations/id/messages',
};

describe('conversationSchemasFor 2026-12-01', () => {
  const schemas = conversationSchemasFor('2026-12-01');

  it('accepts an empty request', () => {
    expect(schemas.request.safeParse({}).success).toBe(true);
  });

  it('refuses firstMessageAt in a request', () => {
    const result = schemas.request.safeParse({
      firstMessageAt: FIRST_MESSAGE_AT,
    });

    expect(result.success).toBe(false);
  });

  it('leaves the message timestamps out of a response', () => {
    expect(schemas.response.parse(REPRESENTATION)).toEqual({
      id: REPRESENTATION.id,
      type: 'conversation',
      messagesUrl: REPRESENTATION.messagesUrl,
    });
  });
});

describe('conversationSchemasFor 2027-03-01', () => {
  const schemas = conversationSchemasFor('2027-03-01');

  it('accepts a request with a firstMessageAt datetime', () => {
    const result = schemas.request.safeParse({
      firstMessageAt: FIRST_MESSAGE_AT,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['is missing', {}],
    ['is not a datetime', { firstMessageAt: 'yesterday' }],
  ])('refuses a request whose firstMessageAt %s', (_case, body) => {
    expect(schemas.request.safeParse(body).success).toBe(false);
  });

  it('shows the message timestamps in a response', () => {
    expect(schemas.response.parse(REPRESENTATION)).toEqual(REPRESENTATION);
  });
});
