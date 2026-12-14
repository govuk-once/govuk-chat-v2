import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Entity, Service } from 'electrodb';

const table = process.env.CHAT_API_TABLE_NAME;
if (!table) {
  throw new Error('CHAT_API_TABLE_NAME is not configured');
}

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const Conversation = new Entity({
  model: {
    service: 'conversation-store',
    entity: 'conversation',
    version: '1',
  },
  attributes: {
    conversationId: { type: 'string', required: true },
    endUserId: { type: 'string', required: true, readOnly: true },
    createdAt: { type: 'string', required: true, readOnly: true },
    updatedAt: { type: 'string', required: true },
    expiresAt: { type: 'number', required: true },
    firstMessageAt: { type: 'string' },
    lastMessageAt: { type: 'string' },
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
