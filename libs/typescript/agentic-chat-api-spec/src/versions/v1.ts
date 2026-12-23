import { z } from 'zod';

import * as blocks from '../schemas/blocks.ts';
import * as conversations from '../schemas/conversations.ts';
import * as errors from '../schemas/errors.ts';
import * as componentBlockEvents from '../schemas/events/component-block.ts';
import * as invokeEvents from '../schemas/events/invoke.ts';
import * as textBlockEvents from '../schemas/events/text-block.ts';
import * as updateEvents from '../schemas/events/update.ts';
import * as feedback from '../schemas/feedback.ts';
import * as jsonPointer from '../schemas/json-pointer.ts';
import * as messageInputs from '../schemas/message-inputs.ts';
import * as messages from '../schemas/messages.ts';
import * as parameters from '../schemas/parameters.ts';
import * as text from '../schemas/text.ts';
import * as urls from '../schemas/urls.ts';

// Each schema, by the name it's documented under.
export const schemas = {
  ...blocks,
  ...conversations,
  ...errors,
  ...componentBlockEvents,
  ...invokeEvents,
  ...textBlockEvents,
  ...updateEvents,
  ...feedback,
  ...jsonPointer,
  ...messageInputs,
  ...messages,
  ...parameters,
  ...text,
  ...urls,
};

const baseEvents = [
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

// Events are in the order to document them in. Updates share a type, so
// they're in a union of their own, told apart by updateType. The agent's is
// a union too, so an update it doesn't send is told apart from an invalid one.
export const agentEvent = z.discriminatedUnion('type', [
  ...baseEvents,
  z.discriminatedUnion('updateType', [schemas.GuardrailTriggeredUpdateEvent]),
]);

export const apiEvent = z.discriminatedUnion('type', [
  ...baseEvents,
  z.discriminatedUnion('updateType', [
    schemas.UserMessageUpdateEvent,
    schemas.AssistantMessageUpdateEvent,
    schemas.GuardrailTriggeredUpdateEvent,
  ]),
]);
