import { describe, expect, it } from 'vitest';
import { MessageCursor, MessageCursorSchema } from './message-cursor.ts';

const POSITION = {
  addedAt: '2026-12-18T09:30:00.123Z',
  messageId: crypto.randomUUID(),
};

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('MessageCursor', () => {
  it.each(['before', 'after'] as const)(
    'round-trips a %s cursor through MessageCursorSchema',
    (direction) => {
      const cursor = MessageCursor[direction](POSITION);

      expect(MessageCursorSchema.parse(cursor.toString())).toEqual(cursor);
    },
  );
});

describe('MessageCursorSchema', () => {
  const valid = { direction: 'before', ...POSITION };

  it.each([
    ['is not JSON', Buffer.from('not json').toString('base64url')],
    ['has an unknown direction', encodeJson({ ...valid, direction: 'up' })],
    ['has an invalid addedAt', encodeJson({ ...valid, addedAt: 'yesterday' })],
    ['has an extra key', encodeJson({ ...valid, conversationId: 'abc' })],
  ])('rejects a token that %s', (_case, token) => {
    expect(MessageCursorSchema.safeParse(token).success).toBe(false);
  });
});
