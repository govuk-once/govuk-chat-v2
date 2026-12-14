import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ASSISTANT_MESSAGE_SCHEMAS,
  MessageSchema,
  USER_MESSAGE_SCHEMAS,
} from './message-schemas.ts';
import { CHAT_AGUI_VERSIONS } from './versions.ts';

const userSchema = z.object({ role: z.literal('user'), content: z.string() });

describe('MessageSchema', () => {
  it('defaults to every version', () => {
    const message = new MessageSchema('UserMessage', userSchema);

    expect(message.versions).toEqual(new Set(CHAT_AGUI_VERSIONS));
  });

  it("rejects a name that can't be a file name or OpenAPI reference", () => {
    expect(() => new MessageSchema('User message', userSchema)).toThrow();
  });
});

describe.each([
  ['USER_MESSAGE_SCHEMAS', USER_MESSAGE_SCHEMAS],
  ['ASSISTANT_MESSAGE_SCHEMAS', ASSISTANT_MESSAGE_SCHEMAS],
])('%s', (_, messages) => {
  it('has no two messages with the same name', () => {
    const names = messages.map((message) => message.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it.each(CHAT_AGUI_VERSIONS)(
    'uses each schema at most once in %s',
    (version) => {
      const schemas = messages
        .filter((message) => message.versions.has(version))
        .map((message) => message.schema);

      expect(new Set(schemas).size).toBe(schemas.length);
    },
  );
});
