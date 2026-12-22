import { getSchema, type SchemaOf } from '@govuk-chat-v2/agentic-chat-api-spec';
import type { APIGatewayProxyResult } from 'aws-lambda';
import type { z } from 'zod';
import type { ClientInputHeaders } from '../../../schemas/client-input.ts';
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
import { findEndUserConversation } from '../../persistence/conversations.ts';
import { conversationResponse } from '../../http/conversation-response.ts';

type ShowConversationEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'path', z.infer<SchemaOf<'ConversationPathParameters'>>>;

async function show(
  event: ShowConversationEvent,
): Promise<APIGatewayProxyResult> {
  const { conversationId } = event.pathParameters;
  logger.appendKeys({ conversationId });

  const conversation = await findEndUserConversation(
    event.headers['end-user-id'],
    conversationId,
  );
  return conversation
    ? conversationResponse(200, conversation.conversationId, event.apiVersion)
    : errorResponses.general(404, 'Conversation not found');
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
      ),
  handler: show,
});
