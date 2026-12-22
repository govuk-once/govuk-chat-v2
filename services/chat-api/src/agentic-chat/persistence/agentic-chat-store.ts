import type { BlockBase } from '@govuk-chat-v2/agentic-chat-api-spec';
import { CustomAttributeType, Entity, Service } from 'electrodb';
import { client, table } from '../../persistence/chat-table.ts';

// A block of a message, as the spec's Block schema gives it. It's stored as
// it was streamed, so a message renders the same way when it's read later.
export interface MessageBlock extends BlockBase {
  [field: string]: unknown;
}

// Keyed by the id alone, which we generate and which is also the agent
// runtime's session id, so creating one fails if the id is already taken.
// The end user it belongs to is checked when it's read.
const Conversation = new Entity({
  model: { service: 'agentic-chat', entity: 'conversation', version: '1' },
  attributes: {
    conversationId: { type: 'string', required: true, readOnly: true },
    endUserId: { type: 'string', required: true, readOnly: true },
    createdAt: { type: 'string', required: true, readOnly: true },
    updatedAt: { type: 'string', required: true },
    firstMessageAt: { type: 'string' },
    lastMessageAt: { type: 'string' },
    expiresAt: { type: 'number', required: true },
  },
  indexes: {
    primary: {
      pk: { field: 'pk', composite: ['conversationId'] },
      sk: { field: 'sk', composite: [] },
    },
  },
});

// Stops a conversation invoking the agent more than once at a time, as each
// invocation responds to the messages before it. It's created when an
// invocation starts, and creating it fails if one is already running. It's
// deleted when the invocation ends, but only by the one that created it,
// which it names by the id of the user message it's for. Its expiresAt is a
// lease as long as the streaming lambda's timeout, so a lambda that dies
// without deleting it can't block the conversation for longer than the
// invocation could have lasted. A lease that has run out counts as unclaimed.
const InvokeLock = new Entity({
  model: { service: 'agentic-chat', entity: 'invokeLock', version: '1' },
  attributes: {
    conversationId: { type: 'string', required: true },
    userMessageId: { type: 'string', required: true },
    expiresAt: { type: 'number', required: true },
  },
  indexes: {
    primary: {
      pk: { field: 'pk', composite: ['conversationId'] },
      sk: { field: 'sk', composite: [] },
    },
  },
});

// A message the end user sent, with the blocks a client renders it from.
// Kept apart from AssistantMessage, as v1 keeps its turns, so the two can
// store different fields.
const UserMessage = new Entity({
  model: { service: 'agentic-chat', entity: 'userMessage', version: '1' },
  attributes: {
    conversationId: { type: 'string', required: true },
    messageId: { type: 'string', required: true },
    messageType: { type: ['user'] as const, required: true },
    addedAt: { type: 'string', required: true, readOnly: true },
    blocks: {
      type: CustomAttributeType<MessageBlock[]>('any'),
      required: true,
    },
    expiresAt: { type: 'number', required: true },
  },
  indexes: {
    primary: {
      pk: { field: 'pk', composite: ['conversationId'] },
      sk: { field: 'sk', composite: ['messageId'] },
    },
    byAddedAt: {
      index: 'gsi1',
      collection: 'conversationMessages',
      type: 'clustered',
      pk: { field: 'gsi1pk', composite: ['conversationId'] },
      sk: { field: 'gsi1sk', composite: ['addedAt', 'messageId'] },
    },
  },
});

// A message the agent sent. It shares the conversationMessages collection
// with UserMessage, so a page reads both in order.
const AssistantMessage = new Entity({
  model: { service: 'agentic-chat', entity: 'assistantMessage', version: '1' },
  attributes: {
    conversationId: { type: 'string', required: true },
    messageId: { type: 'string', required: true },
    messageType: { type: ['assistant'] as const, required: true },
    addedAt: { type: 'string', required: true, readOnly: true },
    blocks: {
      type: CustomAttributeType<MessageBlock[]>('any'),
      required: true,
    },
    expiresAt: { type: 'number', required: true },
  },
  indexes: {
    primary: {
      pk: { field: 'pk', composite: ['conversationId'] },
      sk: { field: 'sk', composite: ['messageId'] },
    },
    byAddedAt: {
      index: 'gsi1',
      collection: 'conversationMessages',
      type: 'clustered',
      pk: { field: 'gsi1pk', composite: ['conversationId'] },
      sk: { field: 'gsi1sk', composite: ['addedAt', 'messageId'] },
    },
  },
});

export const agenticChatStore = new Service(
  {
    conversation: Conversation,
    invokeLock: InvokeLock,
    userMessage: UserMessage,
    assistantMessage: AssistantMessage,
  },
  { table, client },
);
