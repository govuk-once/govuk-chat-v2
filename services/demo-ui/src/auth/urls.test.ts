import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { appOrigin } from './urls.ts';

// Requests reach the app over plain HTTP, after TLS termination.
function requestWithHost(host: string): NextRequest {
  return new NextRequest(`http://${host}/`, { headers: { host } });
}

describe('appOrigin', () => {
  it('uses http for localhost, where `next dev` serves plain HTTP', () => {
    expect(appOrigin(requestWithHost('localhost:3000'))).toBe(
      'http://localhost:3000',
    );
  });

  it('uses https for any other host', () => {
    expect(appOrigin(requestWithHost('chat.example.com'))).toBe(
      'https://chat.example.com',
    );
  });
});
