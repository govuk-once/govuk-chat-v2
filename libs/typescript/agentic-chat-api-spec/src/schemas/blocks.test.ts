import { describe, expect, it } from 'vitest';

import { GuardrailNoticeComponentBlock } from './blocks.ts';

describe('component blocks', () => {
  const block = {
    id: '2d4e6f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f',
    type: 'componentBlock',
    componentBlockType: 'guardrailNotice',
    data: {
      content: { type: 'textContent', text: 'Blocked', format: 'plain' },
    },
  };

  it('accept fallback content that points to text in the block', () => {
    const result = GuardrailNoticeComponentBlock.safeParse({
      ...block,
      fallbackContent: { type: 'jsonPointer', pointer: '/data/content' },
    });

    expect(result.error).toBeUndefined();
  });

  it.each(['/content', '/data/content/text/more'])(
    "reject fallback content pointing to %j, which isn't text",
    (pointer) => {
      const result = GuardrailNoticeComponentBlock.safeParse({
        ...block,
        fallbackContent: { type: 'jsonPointer', pointer },
      });

      expect(result.error?.issues[0]?.path).toEqual([
        'fallbackContent',
        'pointer',
      ]);
    },
  );
});
