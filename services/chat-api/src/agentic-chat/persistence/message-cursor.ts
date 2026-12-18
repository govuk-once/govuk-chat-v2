import { z } from 'zod';

const INVALID_CURSOR_MESSAGE = 'cursor must be a valid cursor';

const MessageCursorPayloadSchema = z.strictObject({
  direction: z.enum(['before', 'after']),
  addedAt: z.iso.datetime(),
  messageId: z.uuid(),
});

type MessageCursorPayload = z.infer<typeof MessageCursorPayloadSchema>;
type MessagePosition = Pick<MessageCursorPayload, 'addedAt' | 'messageId'>;

// A position in a conversation's messages, and the direction to page from
// it, as the chat API's TurnCursor is for a thread's turns.
export class MessageCursor {
  static before({ addedAt, messageId }: MessagePosition): MessageCursor {
    return new MessageCursor({ direction: 'before', addedAt, messageId });
  }

  static after({ addedAt, messageId }: MessagePosition): MessageCursor {
    return new MessageCursor({ direction: 'after', addedAt, messageId });
  }

  readonly direction: MessageCursorPayload['direction'];
  readonly addedAt: string;
  readonly messageId: string;

  constructor({ direction, addedAt, messageId }: MessageCursorPayload) {
    this.direction = direction;
    this.addedAt = addedAt;
    this.messageId = messageId;
  }

  toString(): string {
    const payload: MessageCursorPayload = {
      direction: this.direction,
      addedAt: this.addedAt,
      messageId: this.messageId,
    };
    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }
}

// Reads a cursor from the base64url text a client sends back.
export const MessageCursorSchema = z
  .string()
  .transform((token, context): MessageCursor => {
    try {
      const json: unknown = JSON.parse(
        Buffer.from(token, 'base64url').toString('utf8'),
      );
      return new MessageCursor(MessageCursorPayloadSchema.parse(json));
    } catch {
      context.addIssue({ code: 'custom', message: INVALID_CURSOR_MESSAGE });
      return z.NEVER;
    }
  });
