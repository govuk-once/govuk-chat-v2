import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

export const EndUserIdHeader = registerSchema(
  'EndUserIdHeader',
  z.uuid().meta({
    description: 'A UUID to represent an end user of the client application',
  }),
);

export const ConversationIdPath = registerSchema(
  'ConversationIdPath',
  z.uuid(),
);

export const MessageIdPath = registerSchema('MessageIdPath', z.uuid());
