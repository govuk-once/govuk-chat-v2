import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ASSISTANT_MESSAGE_SCHEMAS,
  USER_MESSAGE_SCHEMAS,
} from './message-schemas.ts';
import {
  assertValidAssistantMessage,
  assertValidUserMessage,
  getAssistantMessageSchemas,
  getUserMessageSchemas,
  isValidAssistantMessage,
  isValidUserMessage,
} from './messages.ts';
import { DEFAULT_AGUI_VERSION } from './versions.ts';

vi.mock('./message-schemas.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./message-schemas.ts')>();
  return {
    ...original,
    USER_MESSAGE_SCHEMAS: [
      new original.MessageSchema(
        'UserMessage',
        z.object({ role: z.literal('user'), content: z.string() }),
      ),
    ],
    ASSISTANT_MESSAGE_SCHEMAS: [
      new original.MessageSchema(
        'AssistantMessage',
        z.object({ role: z.literal('assistant') }),
      ),
    ],
  };
});

describe.each([
  {
    kind: 'user',
    isValid: isValidUserMessage,
    assertValid: assertValidUserMessage,
    validMessage: { role: 'user', content: 'Hello' },
    invalidMessage: { role: 'user' },
  },
  {
    kind: 'assistant',
    isValid: isValidAssistantMessage,
    assertValid: assertValidAssistantMessage,
    validMessage: { role: 'assistant' },
    invalidMessage: { role: 'user' },
  },
])(
  '$kind messages',
  ({ isValid, assertValid, validMessage, invalidMessage }) => {
    it('accepts a valid message', () => {
      expect(isValid(DEFAULT_AGUI_VERSION, validMessage)).toBe(true);
      expect(() =>
        assertValid(DEFAULT_AGUI_VERSION, validMessage),
      ).not.toThrow();
    });

    it('rejects an invalid message', () => {
      expect(isValid(DEFAULT_AGUI_VERSION, invalidMessage)).toBe(false);
      expect(() => assertValid(DEFAULT_AGUI_VERSION, invalidMessage)).toThrow(
        z.ZodError,
      );
    });
  },
);

describe('getUserMessageSchemas', () => {
  it('returns the user messages in the version', () => {
    expect(getUserMessageSchemas(DEFAULT_AGUI_VERSION)).toEqual(
      USER_MESSAGE_SCHEMAS,
    );
  });
});

describe('getAssistantMessageSchemas', () => {
  it('returns the assistant messages in the version', () => {
    expect(getAssistantMessageSchemas(DEFAULT_AGUI_VERSION)).toEqual(
      ASSISTANT_MESSAGE_SCHEMAS,
    );
  });
});
