import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';
import {
  clearConversationId,
  readConversationId,
  setConversationId,
} from './cookies.ts';

const CONVERSATION_ID = crypto.randomUUID();

function requestCookies(cookie: string): NextRequest['cookies'] {
  return new NextRequest('http://localhost/', { headers: { cookie } }).cookies;
}

describe('readConversationId', () => {
  it('returns the conversation id from the cookie', () => {
    expect(
      readConversationId(requestCookies(`conversation_id=${CONVERSATION_ID}`)),
    ).toBe(CONVERSATION_ID);
  });

  it('ignores a cookie that is not a UUID', () => {
    expect(
      readConversationId(requestCookies('conversation_id=../../other')),
    ).toBeUndefined();
  });
});

describe('setConversationId', () => {
  it('sets the conversation cookie', () => {
    const response = new NextResponse();

    setConversationId(response, CONVERSATION_ID);

    expect(response.cookies.get('conversation_id')?.value).toBe(
      CONVERSATION_ID,
    );
  });
});

describe('clearConversationId', () => {
  it('clears the conversation cookie', () => {
    const response = new NextResponse();

    clearConversationId(response);

    expect(response.cookies.get('conversation_id')?.value).toBe('');
  });
});
