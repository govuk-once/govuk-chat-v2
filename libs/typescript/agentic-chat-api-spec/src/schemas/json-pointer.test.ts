import { describe, expect, it } from 'vitest';

import { JsonPointer } from './json-pointer.ts';

describe('JsonPointer', () => {
  it.each(['', '/', '/content', '/sources/0/title', '/a~0b~1c', '/..'])(
    'accepts %j',
    (pointer) => {
      expect(
        JsonPointer.safeParse({ type: 'jsonPointer', pointer }).success,
      ).toBe(true);
    },
  );

  it.each(['content', '#/content', '/a~2b', '/a~'])('rejects %j', (pointer) => {
    expect(
      JsonPointer.safeParse({ type: 'jsonPointer', pointer }).success,
    ).toBe(false);
  });
});
