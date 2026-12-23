import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { RequestPart } from '../../http/errors.ts';
import { errorResponses } from './errors.ts';

function issueAt(path: PropertyKey[]): z.ZodError {
  return new z.ZodError([
    { code: 'custom', path, message: 'Invalid', input: undefined },
  ]);
}

function details(error: z.ZodError, part: RequestPart) {
  const body = JSON.parse(errorResponses.validation(error, part).body) as {
    details: unknown;
  };
  return body.details;
}

describe('errorResponses.validation', () => {
  it("points to a problem in the body, escaping each token's ~ and /", () => {
    expect(details(issueAt(['blocks', 0, 'a/b~c']), 'body')).toEqual([
      { in: 'body', pointer: '/blocks/0/a~1b~0c', message: 'Invalid' },
    ]);
  });

  it('names the parameter or header a problem is in', () => {
    expect(details(issueAt(['end-user-id']), 'header')).toEqual([
      { in: 'header', name: 'end-user-id', message: 'Invalid' },
    ]);
  });

  it("gives no name for a problem that isn't in one parameter", () => {
    expect(details(issueAt([]), 'path')).toEqual([
      { in: 'path', message: 'Invalid' },
    ]);
  });
});
