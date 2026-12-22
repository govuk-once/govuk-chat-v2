import { describe, expect, it } from 'vitest';

import {
  GuardrailNoticeComponentBlock,
  SourcesSummaryComponentBlock,
} from './blocks.ts';

describe('component blocks', () => {
  const id = '2d4e6f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f';

  it('accept fallback content that points to text in the block', () => {
    const result = GuardrailNoticeComponentBlock.safeParse({
      id,
      type: 'componentBlock',
      componentBlockType: 'guardrailNotice',
      data: {
        content: { type: 'textContent', text: 'Blocked', format: 'plain' },
      },
      fallbackContent: { type: 'jsonPointer', pointer: '/data/content' },
    });

    expect(result.error).toBeUndefined();
  });

  it.each(['/data/sources', '/data/sources/0/title/more'])(
    "reject fallback content pointing to %j, which isn't text",
    (pointer) => {
      const result = SourcesSummaryComponentBlock.safeParse({
        id,
        type: 'componentBlock',
        componentBlockType: 'sourcesSummary',
        data: { sources: [{ url: 'https://www.gov.uk/', title: 'GOV.UK' }] },
        fallbackContent: { type: 'jsonPointer', pointer },
      });

      expect(result.error?.issues[0]?.path).toEqual([
        'fallbackContent',
        'pointer',
      ]);
    },
  );
});
