import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// z.url() only accepts absolute URLs, so a base relative one is checked as a
// path, with an optional query and fragment: it starts with a single slash,
// as a browser would read // or /\ as naming a host, and has no whitespace.
export const BaseRelativeUrl = registerSchema(
  'BaseRelativeUrl',
  z
    .string()
    .regex(/^\/(?![/\\])\S*$/)
    .meta({
      description:
        "A URL that starts with a slash, to append to the API's base URL.",
      examples: ['/agentic-chat/v1/conversations'],
    }),
);
