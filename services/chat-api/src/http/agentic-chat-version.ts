import type { MiddlewareObj, Request } from '@middy/core';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import type { z } from 'zod';
import {
  AGENTIC_CHAT_MEDIA_TYPE,
  AGENTIC_CHAT_VERSIONS,
  DEFAULT_VERSION,
  type AgenticChatVersion,
} from '../agentic-chat-protocol/versions.ts';
import { buildJsonErrorResponse, type JsonErrorResponse } from './errors.ts';
import { validateAgainstSchema } from './zod-validator.ts';

type RequestSchemasByVersion = {
  [V in AgenticChatVersion]: { request: z.ZodType };
};

// One event type per version, so checking agenticChatVersion narrows the
// body to that version's request.
export type AgenticChatRequestEvent<S extends RequestSchemasByVersion> = {
  [V in AgenticChatVersion]: Omit<APIGatewayProxyEvent, 'body'> & {
    agenticChatVersion: V;
    body: z.infer<S[V]['request']>;
  };
}[AgenticChatVersion];

export function agenticChatMediaType(version: AgenticChatVersion): string {
  return `${AGENTIC_CHAT_MEDIA_TYPE}; version=${version}`;
}

function isAgenticChatVersion(value: string): value is AgenticChatVersion {
  return (AGENTIC_CHAT_VERSIONS as readonly string[]).includes(value);
}

// The version a Content-Type or Accept header names on our media type.
// Plain application/json, */* and our media type without a version name
// none.
function headerVersion(
  header = '',
): AgenticChatVersion | 'unknown' | undefined {
  const mediaRanges = header.split(',');
  for (const mediaRange of mediaRanges) {
    const [type, ...parameters] = mediaRange
      .split(';')
      .map((part) => part.trim());
    if (type?.toLowerCase() !== AGENTIC_CHAT_MEDIA_TYPE) continue;

    const version = parameters
      .find((parameter) => parameter.startsWith('version='))
      ?.slice('version='.length);
    if (version) {
      return isAgenticChatVersion(version) ? version : 'unknown';
    }
  }
  return undefined;
}

function negotiateVersion(
  headers: APIGatewayProxyEvent['headers'],
): { version: AgenticChatVersion } | { response: JsonErrorResponse } {
  const requestVersion = headerVersion(headers['content-type']);
  if (requestVersion === 'unknown') {
    return {
      response: buildJsonErrorResponse(415, {
        error: 'Unsupported Media Type',
      }),
    };
  }

  const responseVersion = headerVersion(headers.accept);
  return responseVersion === 'unknown' ||
    (requestVersion && responseVersion && requestVersion !== responseVersion)
    ? { response: buildJsonErrorResponse(406, { error: 'Not Acceptable' }) }
    : { version: requestVersion ?? responseVersion ?? DEFAULT_VERSION };
}

/**
Picks the agentic chat version a request asked for from its Content-Type
and Accept headers, then validates the parsed body against that version's
request schema. Expects headers normalised to lower case and the body
parsed from JSON.
*/
export function agenticChatRequestValidator<S extends RequestSchemasByVersion>(
  schemasFor: <V extends AgenticChatVersion>(version: V) => S[V],
): MiddlewareObj<AgenticChatRequestEvent<S>> {
  return {
    before: (request: Request<AgenticChatRequestEvent<S>>) => {
      const negotiation = negotiateVersion(request.event.headers);
      if ('response' in negotiation) return negotiation.response;

      const { version } = negotiation;
      const result = validateAgainstSchema(
        request.event.body ?? {},
        schemasFor(version).request,
        'body',
      );
      if ('response' in result) return result.response;

      Object.assign(request.event, {
        agenticChatVersion: version,
        body: result.data,
      });
    },
  };
}
