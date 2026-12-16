import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// z.url() only accepts absolute URLs, so a base relative one is checked as a
// path: a single leading slash, not // which would name a host.
export const BaseRelativeUrl = registerSchema(
  'BaseRelativeUrl',
  z
    .string()
    .regex(/^\/(?!\/)/)
    .meta({
      description:
        "A path to append to the API's base URL, rather than resolve against its host.",
    }),
);
