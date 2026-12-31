import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { send, stubDynamoDBDocumentClient } from '../../test-utils/dynamodb.ts';
import type {
  beginInvoke,
  finishInvoke,
  MessageExchange,
  releaseInvoke,
} from './invokes.ts';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const LEASE_SECONDS = 30;
const A_YEAR_AHEAD = NOW_SECONDS + 31_536_000;

const END_USER_ID = crypto.randomUUID();
const KEY = {
  conversationId: crypto.randomUUID(),
  userMessageId: crypto.randomUUID(),
};
const CONVERSATION_PK = `$agentic-chat#conversationid_${KEY.conversationId}`;

const EXCHANGE: MessageExchange = {
  userMessage: {
    messageId: KEY.userMessageId,
    addedAt: '2026-12-18T11:59:58.000Z',
    blocks: [{ id: crypto.randomUUID(), type: 'textBlock' }],
  },
  assistantMessage: {
    messageId: crypto.randomUUID(),
    addedAt: '2026-12-18T11:59:59.000Z',
    blocks: [{ id: crypto.randomUUID(), type: 'textBlock' }],
  },
};

const testEnv = {} as {
  beginInvoke: typeof beginInvoke;
  finishInvoke: typeof finishInvoke;
  releaseInvoke: typeof releaseInvoke;
};

beforeAll(async () => {
  stubDynamoDBDocumentClient();
  vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
  vi.stubEnv('INVOKE_LOCK_LEASE_SECONDS', String(LEASE_SECONDS));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);

  const invokesModule = await import('./invokes.ts');
  testEnv.beginInvoke = invokesModule.beginInvoke;
  testEnv.finishInvoke = invokesModule.finishInvoke;
  testEnv.releaseInvoke = invokesModule.releaseInvoke;
});

afterAll(() => {
  vi.useRealTimers();
});

function transactionCancelled(codes: string[]): Error {
  return Object.assign(new Error('Transaction cancelled'), {
    CancellationReasons: codes.map((Code) => ({ Code })),
  });
}

interface WriteItem {
  Key?: Record<string, string>;
  Item?: Record<string, unknown>;
  ConditionExpression?: string;
  UpdateExpression?: string;
  ExpressionAttributeNames?: Record<string, string>;
  ExpressionAttributeValues?: Record<string, unknown>;
}

interface TransactItem {
  Put?: WriteItem;
  Update?: WriteItem;
  Delete?: WriteItem;
  ConditionCheck?: WriteItem;
}

function transactItems(): TransactItem[] {
  const input = send.mock.calls[0][0] as {
    input: { TransactItems?: TransactItem[] };
  };
  return input.input.TransactItems ?? expect.fail('Expected a transaction');
}

function conditionValues(item: WriteItem | undefined): unknown[] {
  return Object.values(item?.ExpressionAttributeValues ?? {});
}

describe('configuration', () => {
  it('throws during module import when INVOKE_LOCK_LEASE_SECONDS is not configured', async () => {
    vi.resetModules();
    vi.stubEnv('CHAT_API_TABLE_NAME', 'test-chat-api');
    vi.stubEnv('INVOKE_LOCK_LEASE_SECONDS', undefined);

    await expect(import('./invokes.ts')).rejects.toThrow(
      'INVOKE_LOCK_LEASE_SECONDS is not configured',
    );
  });
});

describe('beginInvoke', () => {
  it("checks the conversation is the end user's, claims its lock and checks the user message is new in one transaction", async () => {
    send.mockResolvedValueOnce({});

    await expect(testEnv.beginInvoke(END_USER_ID, KEY)).resolves.toEqual({
      status: 'claimed',
    });

    const [conversationCheck, lock, userMessageCheck] = transactItems();
    expect(conversationCheck.ConditionCheck?.Key).toEqual({
      pk: CONVERSATION_PK,
      sk: '$conversation_1',
    });
    expect(conditionValues(conversationCheck.ConditionCheck)).toEqual(
      expect.arrayContaining([END_USER_ID, NOW_SECONDS]),
    );
    expect(lock.Put?.Item).toMatchObject({
      pk: CONVERSATION_PK,
      sk: '$invokelock_1',
      userMessageId: KEY.userMessageId,
      expiresAt: NOW_SECONDS + LEASE_SECONDS,
    });
    expect(lock.Put?.ConditionExpression).toMatch(
      /attribute_not_exists\(.+\) OR .+ <= /,
    );
    expect(userMessageCheck.ConditionCheck?.Key).toEqual({
      pk: CONVERSATION_PK,
      sk: `$usermessage_1#messageid_${KEY.userMessageId}`,
    });
    expect(userMessageCheck.ConditionCheck?.ConditionExpression).toMatch(
      /attribute_not_exists/,
    );
  });

  it.each([
    ['conversation-not-found', ['ConditionalCheckFailed', 'None', 'None']],
    [
      'conversation-not-found',
      ['ConditionalCheckFailed', 'ConditionalCheckFailed', 'None'],
    ],
    ['conversation-busy', ['None', 'ConditionalCheckFailed', 'None']],
    ['conversation-busy', ['None', 'TransactionConflict', 'None']],
    ['message-already-added', ['None', 'None', 'ConditionalCheckFailed']],
    [
      'message-already-added',
      ['None', 'ConditionalCheckFailed', 'ConditionalCheckFailed'],
    ],
  ])(
    'reports %s when the claim is cancelled with %j',
    async (status, codes) => {
      send.mockRejectedValueOnce(transactionCancelled(codes));

      await expect(testEnv.beginInvoke(END_USER_ID, KEY)).resolves.toEqual({
        status,
      });
    },
  );

  it('throws when the claim is cancelled for another reason', async () => {
    send.mockRejectedValueOnce(
      transactionCancelled(['None', 'ThrottlingError', 'None']),
    );

    await expect(testEnv.beginInvoke(END_USER_ID, KEY)).rejects.toThrow(
      'Invoke claim was cancelled: None, ThrottlingError, None',
    );
  });
});

describe('finishInvoke', () => {
  it('stores both messages, updates the conversation and releases the lock together', async () => {
    send.mockResolvedValueOnce({});

    await testEnv.finishInvoke(KEY, EXCHANGE);

    const [userMessage, assistantMessage, conversation, lock] = transactItems();
    expect(userMessage.Put?.Item).toMatchObject({
      messageType: 'user',
      ...EXCHANGE.userMessage,
      expiresAt: A_YEAR_AHEAD,
    });
    expect(assistantMessage.Put?.Item).toMatchObject({
      messageType: 'assistant',
      ...EXCHANGE.assistantMessage,
      expiresAt: A_YEAR_AHEAD,
    });
    expect(conversation.Update?.UpdateExpression).toMatch(/if_not_exists/);
    expect(conditionValues(conversation.Update)).toEqual(
      expect.arrayContaining([
        EXCHANGE.userMessage.addedAt,
        EXCHANGE.assistantMessage.addedAt,
        A_YEAR_AHEAD,
      ]),
    );
    expect(lock.Delete?.Key).toEqual({
      pk: CONVERSATION_PK,
      sk: '$invokelock_1',
    });
    expect(conditionValues(lock.Delete)).toContain(KEY.userMessageId);
  });

  it('throws when the transaction is cancelled', async () => {
    send.mockRejectedValueOnce(
      transactionCancelled(['None', 'None', 'None', 'ConditionalCheckFailed']),
    );

    await expect(testEnv.finishInvoke(KEY, EXCHANGE)).rejects.toThrow(
      'Invoke completion was cancelled',
    );
  });
});

describe('releaseInvoke', () => {
  it('deletes the lock unless another invocation holds it', async () => {
    send.mockResolvedValueOnce({});

    await testEnv.releaseInvoke(KEY);

    const input = (send.mock.calls[0][0] as { input: WriteItem }).input;
    expect(input.Key).toEqual({ pk: CONVERSATION_PK, sk: '$invokelock_1' });
    expect(input.ConditionExpression).toMatch(/attribute_not_exists\(.+\) OR /);
    expect(conditionValues(input)).toContain(KEY.userMessageId);
  });
});
