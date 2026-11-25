import type { NextRequest } from 'next/server';

export const CALLBACK_PATH = '/api/auth/callback';

// The app's server only serves plain HTTP, so deployed, requests reach it
// after the web function endpoint has terminated TLS, and the request's own
// URL is always http. The endpoint doesn't set X-Forwarded-Proto either, and
// passes on any X-Forwarded-* header the client sends unchecked, so the
// public protocol can't come from the request. As the endpoint only serves
// HTTPS, it's https for any host but localhost, where `next dev` serves
// plain HTTP. The host comes from the Host header, which the endpoint passes
// on.
export function appOrigin(request: NextRequest): string {
  const host = request.headers.get('host');
  const protocol = host?.split(':', 1)[0] === 'localhost' ? 'http' : 'https';
  return `${protocol}://${host}`;
}

export function callbackUrl(request: NextRequest): string {
  return `${appOrigin(request)}${CALLBACK_PATH}`;
}
