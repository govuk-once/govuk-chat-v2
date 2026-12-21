import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export const table = process.env.CHAT_API_TABLE_NAME;
if (!table) {
  throw new Error('CHAT_API_TABLE_NAME is not configured');
}

export const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// One year in seconds.
const RETENTION_PERIOD_IN_SECONDS = 31_536_000;

// DynamoDB TTL and the expiry conditions compare epoch seconds.
export function epochSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

// When a chat record written at `now` expires.
export function chatRegularRetention(now: Date): number {
  return epochSeconds(now) + RETENTION_PERIOD_IN_SECONDS;
}
