import { z } from 'zod';

import { registerSchema } from './register.ts';

export const EndUserIdHeader = registerSchema(
  'EndUserIdHeader',
  z.uuid().meta({
    description: 'A UUID to represent an end user of the client application',
  }),
);
export const conversationIdPath = registerSchema(
  'ConversationIdPath',
  z.uuid(),
);
