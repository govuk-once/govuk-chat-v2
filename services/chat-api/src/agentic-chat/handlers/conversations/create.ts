import httpJsonBodyParser from '@middy/http-json-body-parser';
import { getSchema } from '@govuk-chat-v2/agentic-chat-api-spec';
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
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import { createConversation } from '../../persistence/conversations.ts';
import { conversationResponse } from '../../http/conversation-response.ts';

type CreateConversationEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'body', unknown>;

async function create(
  event: CreateConversationEvent,
): Promise<APIGatewayProxyResult> {
  const conversationId = await createConversation(event.headers['end-user-id']);
  logger.appendKeys({ conversationId });

  return conversationResponse(201, conversationId, event.apiVersion);
}

export const handler = endUserRequestHandler({
  errors: errorResponses,
  middleware: (stack) =>
    stack
      .use(apiVersionResolver())
      .use(httpJsonBodyParser())
      .use(
        versionedValidator('body', (apiVersion) =>
          getSchema('CreateConversationRequest', apiVersion),
        ),
      ),
  handler: create,
});
