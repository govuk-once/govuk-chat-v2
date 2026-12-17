import dedent from 'dedent';
import { z } from 'zod';

import { allApiVersions } from '../api-version-helpers.ts';
import { DEFAULT_API_VERSION } from '../api-versions.ts';
import { registerSchema } from '../schema-register.ts';

export const EndUserIdHeader = registerSchema(
  'EndUserIdHeader',
  z.uuid().meta({
    description: 'A UUID to represent an end user of the client application.',
  }),
);

export const ConversationIdPath = registerSchema(
  'ConversationIdPath',
  z.uuid(),
);

export const MessageIdPath = registerSchema('MessageIdPath', z.uuid());

export const CursorQuery = registerSchema(
  'CursorQuery',
  z.base64url().meta({
    description: dedent`
      A server side generated pagination key, from \`earlierMessagesUrl\` or
      \`laterMessagesUrl\`. Without one, the page returns just the latest
      messages.
    `,
  }),
);

// Optional for the default version, as a client leaving it out is served that
// version. A client of any other version would be served a different API, so
// it's required for theirs.
export const ApiVersionHeaders = allApiVersions().map((apiVersion) => {
  const header = z.literal(apiVersion);
  return registerSchema(
    'ApiVersionHeader',
    apiVersion === DEFAULT_API_VERSION
      ? header
          .meta({
            description: dedent`
              The version to serve. Optional, but always send it in
              production: without it, the default version is served,
              currently this one, which changes as new versions are released.
            `,
          })
          .optional()
      : header.meta({
          description: `The version to serve. Without it, you'll be served API version '${DEFAULT_API_VERSION}'.`,
        }),
    { apiVersions: [apiVersion] },
  );
});
