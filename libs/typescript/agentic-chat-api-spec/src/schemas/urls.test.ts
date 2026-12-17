import { describe, expect, it } from 'vitest';

import { BaseRelativeUrl } from './urls.ts';

describe('BaseRelativeUrl', () => {
  it.each([
    '/agentic-chat/conversations',
    '/agentic-chat/conversations/x/messages?cursor=abc',
    '/agentic-chat/conversations#latest',
  ])('accepts %j', (url) => {
    expect(BaseRelativeUrl.safeParse(url).success).toBe(true);
  });

  it.each([
    'agentic-chat/conversations',
    '//example.com/path',
    String.raw`/\example.com/path`,
    '/agentic-chat/conver sations',
  ])('rejects %j', (url) => {
    expect(BaseRelativeUrl.safeParse(url).success).toBe(false);
  });
});
