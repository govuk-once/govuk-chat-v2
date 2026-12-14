import { describe, expect, it } from 'vitest';
import {
  AssistantTurnMessagesSchema,
  UserTurnMessagesSchema,
} from './turn-messages.ts';

const USER_MESSAGE = {
  id: 'b0000000-0000-4000-8000-000000000001',
  role: 'user',
  content: 'How do I renew my passport?',
};

const ASSISTANT_MESSAGE = {
  id: 'c0000000-0000-4000-8000-000000000001',
  role: 'assistant',
  content: 'You can renew your passport online on GOV.UK.',
};

const ACTIVITY_MESSAGE = {
  id: 'd0000000-0000-4000-8000-000000000001',
  role: 'activity',
  activityType: 'guardrailTriggered',
  content: { blocked: 'user', content: 'Blocked' },
};

describe('UserTurnMessagesSchema', () => {
  it('accepts one user message', () => {
    expect(UserTurnMessagesSchema.safeParse([USER_MESSAGE]).success).toBe(true);
  });

  it.each([
    ['an assistant message', [ASSISTANT_MESSAGE]],
    ['two user messages', [USER_MESSAGE, USER_MESSAGE]],
    ['a field the type does not have', [{ ...USER_MESSAGE, createdAt: 'x' }]],
    ['an AG-UI field we do not store', [{ ...USER_MESSAGE, name: 'Alex' }]],
    [
      'content that is not a string',
      [{ ...USER_MESSAGE, content: [{ type: 'text', text: 'Hello' }] }],
    ],
  ])('rejects %s', (_, messages) => {
    expect(UserTurnMessagesSchema.safeParse(messages).success).toBe(false);
  });
});

describe('AssistantTurnMessagesSchema', () => {
  it('accepts one assistant message', () => {
    expect(
      AssistantTurnMessagesSchema.safeParse([ASSISTANT_MESSAGE]).success,
    ).toBe(true);
  });

  it('accepts an assistant message followed by an activity', () => {
    expect(
      AssistantTurnMessagesSchema.safeParse([
        ASSISTANT_MESSAGE,
        ACTIVITY_MESSAGE,
      ]).success,
    ).toBe(true);
  });

  it.each([
    ['a user message', [USER_MESSAGE]],
    ['two assistant messages', [ASSISTANT_MESSAGE, ASSISTANT_MESSAGE]],
    [
      'an activity before the assistant message',
      [ACTIVITY_MESSAGE, ASSISTANT_MESSAGE],
    ],
    [
      'a field the type does not have',
      [{ ...ASSISTANT_MESSAGE, createdAt: 'x' }],
    ],
    [
      'a field an activity does not have',
      [ASSISTANT_MESSAGE, { ...ACTIVITY_MESSAGE, createdAt: 'x' }],
    ],
  ])('rejects %s', (_, messages) => {
    expect(AssistantTurnMessagesSchema.safeParse(messages).success).toBe(false);
  });
});
