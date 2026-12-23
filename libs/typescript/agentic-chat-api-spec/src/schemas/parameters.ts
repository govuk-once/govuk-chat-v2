import dedent from 'dedent';
import { z } from 'zod';

export const EndUserIdHeader = z.uuid().meta({
  id: 'EndUserIdHeader',
  description: dedent`
    The person using a client, identified by an \`end-user-id\` that the
    client sends with every request. The API trusts the client to say who
    the end user is.
  `,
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

export const MessagePathParameters = z
  .object({ messageId: MessageIdPath, conversationId: ConversationIdPath })
  .meta({ id: 'MessagePathParameters' });

export const ListMessagesQueryParameters = z
  .object({ cursor: CursorQuery.optional() })
  .meta({ id: 'ListMessagesQueryParameters' });
