import dedent from 'dedent';
import { z } from 'zod';

import { registerSchema } from '../schema-register.ts';

// The syntax from RFC 6901 section 3: each reference token follows a slash,
// with a tilde only allowed as the start of the escapes ~0 and ~1.
const JSON_POINTER_SYNTAX = /^(\/([^/~]|~[01])*)*$/;

export const JsonPointer = registerSchema(
  'JsonPointer',
  z
    .object({
      type: z.literal('jsonPointer'),
      pointer: z.stringFormat('json-pointer', JSON_POINTER_SYNTAX).meta({
        description: dedent`
          An [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901) JSON Pointer.
          The field that holds it says which document it's read against.
        `,
        examples: ['/content'],
      }),
    })
    .meta({
      description: 'A reference to a value elsewhere, to save repeating it.',
    }),
);
