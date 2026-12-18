import httpJsonBodyParser from '@middy/http-json-body-parser';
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
  createFeedbackRequestSchema,
  messagePathSchema,
  type CreateFeedbackRequest,
  type MessagePath,
} from '../../http/request-schemas.ts';
import {
  versionedValidator,
  type ValidatedEvent,
} from '../../http/versioned-validator.ts';
import {
  recordFeedback,
  type FeedbackOutcome,
} from '../../persistence/feedback.ts';

const REJECTIONS: Record<
  Exclude<FeedbackOutcome['status'], 'recorded'>,
  { statusCode: number; message: string }
> = {
  'conversation-not-found': {
    statusCode: 404,
    message: 'Conversation not found',
  },
  'message-not-found': { statusCode: 404, message: 'Message not found' },
  'already-given': {
    statusCode: 409,
    message: 'Feedback has already been given for this message',
  },
};

type CreateFeedbackEvent = ValidatedHeadersEvent<ClientInputHeaders> &
  ApiVersionEvent &
  ValidatedEvent<'pathParameters', MessagePath> &
  ValidatedEvent<'body', CreateFeedbackRequest>;

async function create(
  event: CreateFeedbackEvent,
): Promise<APIGatewayProxyResult> {
  const { conversationId, messageId } = event.pathParameters;
  logger.appendKeys({ conversationId, messageId });

  const outcome = await recordFeedback(
    event.headers['end-user-id'],
    { conversationId, messageId },
    event.body.reaction,
  );
  if (outcome.status !== 'recorded') {
    const { statusCode, message } = REJECTIONS[outcome.status];
    return errorResponses.general(statusCode, message);
  }

  return {
    statusCode: 201,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'feedback', ...outcome.feedback }),
  };
}

export const handler = endUserRequestHandler({
  errors: errorResponses,
  middleware: (stack) =>
    stack
      .use(apiVersionResolver())
      .use(versionedValidator('pathParameters', messagePathSchema))
      .use(httpJsonBodyParser())
      .use(versionedValidator('body', createFeedbackRequestSchema)),
  handler: create,
});
