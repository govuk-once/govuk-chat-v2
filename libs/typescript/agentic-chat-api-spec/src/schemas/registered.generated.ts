// This is an auto-generated file - DO NOT EDIT BY HAND!
// It records which schemas are registered for each API version, so their
// types can be looked up. Regenerate it with scripts/generate-schema-types.sh

import type * as schemas from './all.ts';

// Each registered schema, by its name and then the API versions it's in.
export interface SchemasByName {
  AssistantMessage: { 1: typeof schemas.AssistantMessage };
  AssistantMessageUpdateEvent: {
    1: typeof schemas.AssistantMessageUpdateEvent;
  };
  BaseRelativeUrl: { 1: typeof schemas.BaseRelativeUrl };
  Block: { 1: typeof schemas.Block };
  ComponentBlock: { 1: typeof schemas.ComponentBlock };
  ComponentBlockEndedEvent: { 1: typeof schemas.ComponentBlockEndedEvent };
  ComponentBlockEvent: { 1: typeof schemas.ComponentBlockEvent };
  ComponentBlockSnapshotEvent: {
    1: typeof schemas.ComponentBlockSnapshotEvent;
  };
  ComponentBlockStartedEvent: { 1: typeof schemas.ComponentBlockStartedEvent };
  Conversation: { 1: typeof schemas.Conversation };
  ConversationIdPath: { 1: typeof schemas.ConversationIdPath };
  ConversationPathParameters: { 1: typeof schemas.ConversationPathParameters };
  CreateConversationRequest: { 1: typeof schemas.CreateConversationRequest };
  CreateFeedbackRequest: { 1: typeof schemas.CreateFeedbackRequest };
  CreateMessageRequest: { 1: typeof schemas.CreateMessageRequest };
  CursorQuery: { 1: typeof schemas.CursorQuery };
  EndUserIdHeader: { 1: typeof schemas.EndUserIdHeader };
  FallbackBlock: { 1: typeof schemas.FallbackBlock };
  Feedback: { 1: typeof schemas.Feedback };
  GuardrailNoticeComponentBlock: {
    1: typeof schemas.GuardrailNoticeComponentBlock;
  };
  GuardrailTriggeredUpdateEvent: {
    1: typeof schemas.GuardrailTriggeredUpdateEvent;
  };
  HttpError: { 1: typeof schemas.HttpError };
  HttpValidationError: { 1: typeof schemas.HttpValidationError };
  InvokeFailedEvent: { 1: typeof schemas.InvokeFailedEvent };
  InvokeStartedEvent: { 1: typeof schemas.InvokeStartedEvent };
  InvokeSucceededEvent: { 1: typeof schemas.InvokeSucceededEvent };
  Message: { 1: typeof schemas.Message };
  MessageIdPath: { 1: typeof schemas.MessageIdPath };
  MessagesPage: { 1: typeof schemas.MessagesPage };
  OutOfScopeNoticeComponentBlock: {
    1: typeof schemas.OutOfScopeNoticeComponentBlock;
  };
  Reaction: { 1: typeof schemas.Reaction };
  SourcesSummaryComponentBlock: {
    1: typeof schemas.SourcesSummaryComponentBlock;
  };
  TextBlock: { 1: typeof schemas.TextBlock };
  TextBlockDeltaEvent: { 1: typeof schemas.TextBlockDeltaEvent };
  TextBlockEndedEvent: { 1: typeof schemas.TextBlockEndedEvent };
  TextBlockEvent: { 1: typeof schemas.TextBlockEvent };
  TextBlockStartedEvent: { 1: typeof schemas.TextBlockStartedEvent };
  TextContent: { 1: typeof schemas.TextContent };
  TextInput: { 1: typeof schemas.TextInput };
  UserMessage: { 1: typeof schemas.UserMessage };
  UserMessageUpdateEvent: { 1: typeof schemas.UserMessageUpdateEvent };
}

// The events each emitter sends, by API version.
export interface EventsByVersion {
  1: {
    agent:
      | typeof schemas.InvokeStartedEvent
      | typeof schemas.InvokeSucceededEvent
      | typeof schemas.InvokeFailedEvent
      | typeof schemas.TextBlockStartedEvent
      | typeof schemas.TextBlockDeltaEvent
      | typeof schemas.TextBlockEndedEvent
      | typeof schemas.TextBlockEvent
      | typeof schemas.ComponentBlockStartedEvent
      | typeof schemas.ComponentBlockSnapshotEvent
      | typeof schemas.ComponentBlockEndedEvent
      | typeof schemas.ComponentBlockEvent
      | typeof schemas.GuardrailTriggeredUpdateEvent;
    api:
      | typeof schemas.InvokeStartedEvent
      | typeof schemas.InvokeSucceededEvent
      | typeof schemas.InvokeFailedEvent
      | typeof schemas.TextBlockStartedEvent
      | typeof schemas.TextBlockDeltaEvent
      | typeof schemas.TextBlockEndedEvent
      | typeof schemas.TextBlockEvent
      | typeof schemas.ComponentBlockStartedEvent
      | typeof schemas.ComponentBlockSnapshotEvent
      | typeof schemas.ComponentBlockEndedEvent
      | typeof schemas.ComponentBlockEvent
      | typeof schemas.UserMessageUpdateEvent
      | typeof schemas.AssistantMessageUpdateEvent
      | typeof schemas.GuardrailTriggeredUpdateEvent;
  };
}
