import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

export const EndUserIdHeader = registerSchema(
  'EndUserIdHeader',
  z.uuid().meta({
    description: 'A UUID to represent an end user of the client application.',
  }),
);

export const ConversationIdPath = registerSchema(
  'ConversationIdPath',
  z.uuid(),
);

export const MessageIdPath = registerSchema('MessageIdPath', z.uuid());

export const CursorQuery = registerSchema(
  'CursorQuery',
  z.base64url().meta({
    description: dedent`
      A server side generated pagination key, from \`earlierMessagesUrl\` or
      \`laterMessagesUrl\`. Without one, the page returns just the latest
      messages.
    `,
  }),
);

export const ConversationPathParameters = registerSchema(
  'ConversationPathParameters',
  z.object({ conversationId: ConversationIdPath }),
);
