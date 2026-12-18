import { Entity, Service } from 'electrodb';
import { client, table } from '../../persistence/chat-table.ts';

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
    expiresAt: { type: 'number', required: true },
  },
  indexes: {
    primary: {
      pk: { field: 'pk', composite: ['conversationId'] },
      sk: { field: 'sk', composite: [] },
    },
  },
});

export const conversationStore = new Service(
  { conversation: Conversation },
  { table, client },
);
