import { Readable } from 'node:stream';
import { executionModeStreamifyResponse } from '@middy/core/StreamifyResponse';
import httpJsonBodyParser from '@middy/http-json-body-parser';
import {
  BedrockAgentCoreClient,
  InvokeAgentRuntimeCommand,
} from '@aws-sdk/client-bedrock-agentcore';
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
  conversationPathSchema,
  createMessageRequestSchema,
  type ConversationPath,
  type CreateMessageRequest,
} from '../../http/request-schemas.ts';
import {
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import {
  beginInvoke,
  finishInvoke,
  releaseInvoke,
  type InvokeClaim,
  type InvokeKey,
  type StoredMessage,
} from '../../persistence/invokes.ts';
import { relayAgentEvents } from '../../streaming/agent-event-relay.ts';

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
    statusCode: 409,
    message: 'The conversation is already answering a message',
  },
};

interface AgentEventStreamResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Readable;
}

type CreateMessageEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'pathParameters', ConversationPath> &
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
// so it's sent only the new message, as the input it takes.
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

async function releaseClaim(key: InvokeKey): Promise<void> {
  try {
    await releaseInvoke(key);
  } catch (error) {
    logger.error(
      'Releasing the conversation after a failed invocation failed',
      {
        error,
      },
    );
  }
}

async function createMessage(
  event: CreateMessageEvent,
): Promise<AgentEventStreamResponse | JsonErrorResponse> {
  const endUserId = event.headers['end-user-id'];
  const { conversationId } = event.pathParameters;
  logger.appendKeys({ conversationId });

  // TODO: act on the body's idempotencyKey, so a repeated request doesn't
  // invoke the agent again, once we've decided what it should return, such
  // as a 409 or the message it already added.
  const key = { conversationId, userMessageId: crypto.randomUUID() };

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
  const userMessage = toUserMessage(key.userMessageId, event.body);

  // Once the stream is returned, the relay owns the claim and releases it
  // if the invocation fails, so this only covers failures before that point.
  try {
    const source = await invokeAgent(conversationId, endUserId, event.body);
    const events = relayAgentEvents({
      source,
      apiVersion: event.apiVersion,
      conversationId,
      userMessage,
      assistantMessageId: crypto.randomUUID(),
      onSucceeded: (assistantMessage) =>
        finishInvoke(key, { userMessage, assistantMessage }),
      onFailed: () => releaseInvoke(key),
      logContext: { conversationId },
    });

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      body: Readable.from(events),
    };
  } catch (error) {
    await releaseClaim(key);
    throw error;
  }
}

export const handler = endUserRequestHandler({
  errors: errorResponses,
  middleware: (stack) =>
    stack
      .use(apiVersionResolver())
      .use(versionedValidator('pathParameters', conversationPathSchema))
      .use(httpJsonBodyParser())
      .use(versionedValidator('body', createMessageRequestSchema)),
  handler: createMessage,
  middyPlugin: { executionMode: executionModeStreamifyResponse },
});
