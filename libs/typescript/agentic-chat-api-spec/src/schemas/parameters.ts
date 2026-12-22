import dedent from 'dedent';
import { z } from 'zod';

export const EndUserIdHeader = z.uuid().meta({
  id: 'EndUserIdHeader',
  description: 'A UUID to represent an end user of the client application.',
});

export const ConversationIdPath = z.uuid().meta({ id: 'ConversationIdPath' });

export const MessageIdPath = z.uuid().meta({ id: 'MessageIdPath' });

export const CursorQuery = z.base64url().meta({
  id: 'CursorQuery',
  description: dedent`
    A server side generated pagination key, from \`earlierMessagesUrl\` or
    \`laterMessagesUrl\`. Without one, the page returns just the latest
    messages.
  `,
});

export const ConversationPathParameters = z
  .object({ conversationId: ConversationIdPath })
  .meta({ id: 'ConversationPathParameters' });
