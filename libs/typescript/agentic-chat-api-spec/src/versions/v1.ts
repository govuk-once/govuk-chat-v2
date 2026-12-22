import { z } from 'zod';

import * as schemas from '../schemas/all.ts';

const invokeAndBlockEvents = [
  schemas.InvokeStartedEvent,
  schemas.InvokeSucceededEvent,
  schemas.InvokeFailedEvent,
  schemas.TextBlockStartedEvent,
  schemas.TextBlockDeltaEvent,
  schemas.TextBlockEndedEvent,
  schemas.TextBlockEvent,
  schemas.ComponentBlockStartedEvent,
  schemas.ComponentBlockSnapshotEvent,
  schemas.ComponentBlockEndedEvent,
  schemas.ComponentBlockEvent,
] as const;

// Events are listed in the order to document them in. Updates share a type,
// so they're in a union of their own, told apart by updateType.
export const v1 = {
  schemas,
  agentEvent: z.discriminatedUnion('type', [
    ...invokeAndBlockEvents,
    z.discriminatedUnion('updateType', [schemas.GuardrailTriggeredUpdateEvent]),
  ]),
  apiEvent: z.discriminatedUnion('type', [
    ...invokeAndBlockEvents,
    z.discriminatedUnion('updateType', [
      schemas.UserMessageUpdateEvent,
      schemas.AssistantMessageUpdateEvent,
      schemas.GuardrailTriggeredUpdateEvent,
    ]),
  ]),
};
