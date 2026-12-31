import { Readable } from 'node:stream';
import { executionModeStreamifyResponse } from '@middy/core/StreamifyResponse';
import httpJsonBodyParser from '@middy/http-json-body-parser';
import {
  BedrockAgentCoreClient,
  InvokeAgentRuntimeCommand,
} from '@aws-sdk/client-bedrock-agentcore';
import { getSchema, type SchemaOf } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { z } from 'zod';
import type { ClientInputHeaders } from '../../../schemas/client-input.ts';
import type { JsonErrorResponse } from '../../../http/errors.ts';
import type { ValidatedHeadersEvent } from '../../../http/zod-validator.ts';
import { endUserRequestHandler } from '../../../http/end-user-request-handler.ts';
import { logger } from '../../../logging/logger.ts';
import {
  apiVersionResolver,
  type ApiVersionEvent,
} from '../../http/api-version.ts';
import { errorResponses } from '../../http/errors.ts';
import {
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import {
  beginInvoke,
  type InvokeClaim,
  type StoredMessage,
} from '../../persistence/invokes.ts';
import { AgentInvocationStream } from '../../streaming/agent-invocation-stream.ts';

const agentRuntimeArn = process.env.AGENT_RUNTIME_ARN;
if (!agentRuntimeArn) {
  throw new Error('AGENT_RUNTIME_ARN is not configured');
}

const client = new BedrockAgentCoreClient({});

const REJECTIONS: Record<
  Exclude<InvokeClaim['status'], 'claimed'>,
  { statusCode: number; message: string }
> = {
  'conversation-not-found': {
    statusCode: 404,
    message: 'Conversation not found',
  },
  'conversation-busy': {
    statusCode: 423,
    message: 'The conversation is already answering a message',
  },
  'message-already-added': {
    statusCode: 409,
    message: 'The message has already been added',
  },
};

interface AgentEventStreamResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Readable;
}

type CreateMessageRequest = z.infer<SchemaOf<'CreateMessageRequest'>>;

type CreateMessageEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'path', z.infer<SchemaOf<'ConversationPathParameters'>>> &
  ValidatedEvent<'body', CreateMessageRequest>;

function toUserMessage(
  messageId: string,
  { content, format }: CreateMessageRequest,
): StoredMessage {
  return {
    messageId,
    addedAt: new Date().toISOString(),
    blocks: [
      {
        id: crypto.randomUUID(),
        type: 'textBlock',
        content: { type: 'textContent', text: content, format },
      },
    ],
  };
}

// The agent keeps the conversation in its memory, keyed by the session id,
// so it's sent only the new message. It rejects fields it doesn't know, so
// it's sent the input's type and content alone.
async function invokeAgent(
  conversationId: string,
  endUserId: string,
  { type, content }: CreateMessageRequest,
): Promise<AsyncIterable<Uint8Array>> {
  const response = await client.send(
    new InvokeAgentRuntimeCommand({
      agentRuntimeArn,
      runtimeSessionId: conversationId,
      contentType: 'application/json',
      accept: 'text/event-stream',
      qualifier: 'DEFAULT',
      payload: JSON.stringify({ endUserId, input: { type, content } }),
    }),
  );

  // The SDK types 'response.response' as optional, so we guard against it
  // being absent even though the runtime should always return a body.
  if (!response.response) {
    throw new Error('Agent runtime returned no response body');
  }
  return response.response as AsyncIterable<Uint8Array>;
}

async function createMessage(
  event: CreateMessageEvent,
): Promise<AgentEventStreamResponse | JsonErrorResponse> {
  const endUserId = event.headers['end-user-id'];
  const { conversationId } = event.pathParameters;
  logger.appendKeys({ conversationId });

  // The idempotency key is the user message's id, so a retried request
  // names the same message and is refused once it's stored.
  const key = {
    conversationId,
    userMessageId: event.body.idempotencyKey ?? crypto.randomUUID(),
  };

  const claim = await beginInvoke(endUserId, key);
  if (claim.status !== 'claimed') {
    logger.warn('Message rejected before invoking the agent', {
      status: claim.status,
    });
    const { statusCode, message } = REJECTIONS[claim.status];
    return errorResponses.general(statusCode, message);
  }

  // The claim means the conversation's last invocation has finished, so a
  // user message timed from here sorts after that invocation's answer.
  const invocation = new AgentInvocationStream({
    apiVersion: event.apiVersion,
    key,
    userMessage: toUserMessage(key.userMessageId, event.body),
    logContext: { conversationId },
  });

  // Once the stream is returned, it owns the claim and releases it if the
  // invocation fails, so this only covers failures before that point.
  try {
    const source = await invokeAgent(conversationId, endUserId, event.body);
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      body: Readable.from(invocation.responseEvents(source)),
    };
  } catch (error) {
    await invocation.releaseLock();
    throw error;
  }
}

export const handler = endUserRequestHandler({
  errors: errorResponses,
  middleware: (stack) =>
    stack
      .use(apiVersionResolver())
      .use(
        versionedValidator('path', (apiVersion) =>
          getSchema('ConversationPathParameters', apiVersion),
        ),
      )
      .use(httpJsonBodyParser())
      .use(
        versionedValidator('body', (apiVersion) =>
          getSchema('CreateMessageRequest', apiVersion),
        ),
      ),
  handler: createMessage,
  middyPlugin: { executionMode: executionModeStreamifyResponse },
});
