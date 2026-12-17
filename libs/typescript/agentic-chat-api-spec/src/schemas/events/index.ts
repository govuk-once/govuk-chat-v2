export const INVOKE_STARTED_EVENT = 'InvokeStartedEvent';
export const INVOKE_SUCCEEDED_EVENT = 'InvokeSucceededEvent';
export const INVOKE_FAILED_EVENT = 'InvokeFailedEvent';
export const TEXT_BLOCK_STARTED_EVENT = 'TextBlockStartedEvent';
export const TEXT_BLOCK_DELTA_EVENT = 'TextBlockDeltaEvent';
export const TEXT_BLOCK_ENDED_EVENT = 'TextBlockEndedEvent';
export const TEXT_BLOCK_EVENT = 'TextBlockEvent';
export const COMPONENT_BLOCK_STARTED_EVENT = 'ComponentBlockStartedEvent';
export const COMPONENT_BLOCK_SNAPSHOT_EVENT = 'ComponentBlockSnapshotEvent';
export const COMPONENT_BLOCK_ENDED_EVENT = 'ComponentBlockEndedEvent';
export const COMPONENT_BLOCK_EVENT = 'ComponentBlockEvent';
export const UPDATE_EVENT = 'UpdateEvent';
export const USER_MESSAGE_UPDATE_EVENT = 'UserMessageUpdateEvent';
export const ASSISTANT_MESSAGE_UPDATE_EVENT = 'AssistantMessageUpdateEvent';
export const GUARDRAIL_TRIGGERED_UPDATE_EVENT = 'GuardrailTriggeredUpdateEvent';

// TODO: consider an './activity.ts' to report agent progress, once we know
// what and how

// The order to present events in, such as in documentation. Any not listed
// go after these.
export const ORDERED_EVENTS: readonly string[] = [
  INVOKE_STARTED_EVENT,
  INVOKE_SUCCEEDED_EVENT,
  INVOKE_FAILED_EVENT,
  TEXT_BLOCK_STARTED_EVENT,
  TEXT_BLOCK_DELTA_EVENT,
  TEXT_BLOCK_ENDED_EVENT,
  TEXT_BLOCK_EVENT,
  COMPONENT_BLOCK_STARTED_EVENT,
  COMPONENT_BLOCK_SNAPSHOT_EVENT,
  COMPONENT_BLOCK_ENDED_EVENT,
  COMPONENT_BLOCK_EVENT,
  USER_MESSAGE_UPDATE_EVENT,
  ASSISTANT_MESSAGE_UPDATE_EVENT,
  GUARDRAIL_TRIGGERED_UPDATE_EVENT,
];

// An event's type is its schema's name, starting lower case.
export function eventType<Name extends string>(name: Name): Uncapitalize<Name> {
  return (name.charAt(0).toLowerCase() + name.slice(1)) as Uncapitalize<Name>;
}
