import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ApiVersion } from './api-versions.ts';
import { resolveFallbackContent } from './fallback-content.ts';
import { getSchema } from './schemas/index.ts';

vi.mock('./schemas/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./schemas/index.ts')>();
  return { ...actual, getSchema: vi.fn(actual.getSchema) };
});

describe('resolveFallbackContent', () => {
  const content = { type: 'textContent', text: 'Hi', format: 'plain' } as const;

  const block = (
    fallbackContent?: Parameters<
      typeof resolveFallbackContent
    >[0]['fallbackContent'],
  ) => ({ data: { content }, fallbackContent });

  const pointer = (to: string) => block({ type: 'jsonPointer', pointer: to });

  it('returns text fallback content as it is', () => {
    expect(resolveFallbackContent(block(content))).toBe(content);
  });

  it('returns undefined without fallback content', () => {
    expect(resolveFallbackContent(block())).toBeUndefined();
  });

  it('resolves a pointer to text in the block', () => {
    expect(resolveFallbackContent(pointer('/data/content'))).toEqual(content);
  });

  it.each(['/data/content/text', '/data/content/text/more', '/content'])(
    "returns undefined for a pointer to %j, which isn't text",
    (to) => {
      expect(resolveFallbackContent(pointer(to))).toBeUndefined();
    },
  );

  it("parses what a pointer leads to as the version's TextContent", () => {
    const versionTextContent = z.object({ type: z.literal('textContent') });
    vi.mocked(getSchema).mockReturnValueOnce(versionTextContent as never);

    const resolved = resolveFallbackContent(
      pointer('/data/content'),
      2 as ApiVersion,
    );

    expect(getSchema).toHaveBeenCalledWith('TextContent', 2);
    expect(resolved).toEqual({ type: 'textContent' });
  });
});
