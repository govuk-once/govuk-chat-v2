import type { APIGatewayProxyResult } from 'aws-lambda';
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
  conversationPathSchema,
  type ConversationPath,
} from '../../http/request-schemas.ts';
import {
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import { findConversation } from '../../persistence/conversations.ts';
import { conversationResponse } from './conversation-response.ts';

type ShowConversationEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'pathParameters', ConversationPath>;

async function show(
  event: ShowConversationEvent,
): Promise<APIGatewayProxyResult> {
  const { conversationId } = event.pathParameters;
  logger.appendKeys({ conversationId });

  const conversation = await findConversation(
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
      .use(versionedValidator('pathParameters', conversationPathSchema)),
  handler: show,
});
