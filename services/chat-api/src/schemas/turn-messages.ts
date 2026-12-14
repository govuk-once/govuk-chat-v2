import { z } from 'zod';
import {
  ActivityMessageSchema,
  AssistantMessageSchema,
  UserMessageSchema,
} from '@ag-ui/core/schemas';

const TurnUserMessageSchema = UserMessageSchema.pick({ id: true, role: true })
  .extend({ content: z.string() })
  .strict()
  .meta({ id: 'UserMessage' });

const TurnAssistantMessageSchema = AssistantMessageSchema.pick({
  id: true,
  role: true,
})
  .extend({ content: z.string() })
  .strict()
  .meta({ id: 'AssistantMessage' });

const TurnActivityMessageSchema = ActivityMessageSchema.pick({
  id: true,
  role: true,
  activityType: true,
})
  .extend({ content: z.record(z.string(), z.unknown()) })
  .strict()
  .meta({ id: 'ActivityMessage' });

export const UserTurnMessagesSchema = z.tuple([TurnUserMessageSchema]);

export const AssistantTurnMessagesSchema = z
  .tuple([TurnAssistantMessageSchema])
  .rest(TurnActivityMessageSchema);

export type UserTurnMessages = z.infer<typeof UserTurnMessagesSchema>;
export type AssistantTurnMessages = z.infer<typeof AssistantTurnMessagesSchema>;
