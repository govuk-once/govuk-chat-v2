import { z } from 'zod';
import { createDocument } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { fetchSchema } from '../schemas/index.ts';

export function buildOpenApiDocument(apiVersion: ApiVersion) {
  const schema = (name: string) => fetchSchema(name, apiVersion);

  const commonHeaderParameters = z.object({
    'end-user-id': schema('EndUserIdHeader'),
    'api-version': z.literal(apiVersion).meta({
      id: 'ApiVersionHeader',
      description: 'The header to provide to be served this API',
    }),
  });

  return createDocument({
    openapi: '3.2.0',
    info: { title: 'GOV.UK Chat - Agentic Chat API', version: apiVersion },
    paths: {
      '/agentic-chat/conversations': {
        post: {
          summary: 'Create a conversation',
          requestParams: {
            header: commonHeaderParameters,
          },
          requestBody: {
            content: {
              'application/json': {
                schema: schema('CreateConversationRequest'),
              },
            },
          },
          responses: {
            '201': {
              description: 'The conversation created.',
              content: {
                'application/json': {
                  schema: schema('Conversation'),
                },
              },
            },
          },
        },
      },
      '/agentic-chat/conversations/{conversationId}': {
        get: {
          summary: 'Fetch a conversation',
          requestParams: {
            path: z.object({ conversationId: schema('ConversationIdPath') }),
            header: commonHeaderParameters,
          },
          responses: {
            '200': {
              description: 'The conversation.',
              content: {
                'application/json': {
                  schema: schema('Conversation'),
                },
              },
            },
          },
        },
      },
      '/agentic-chat/conversations/{conversationId}/messages/{messageId}/feedback':
        {
          post: {
            summary: 'Add feedback to a message',
            requestParams: {
              path: z.object({
                messageId: schema('MessageIdPath'),
                conversationId: schema('ConversationIdPath'),
              }),
              header: commonHeaderParameters,
            },
            requestBody: {
              content: {
                'application/json': {
                  schema: schema('CreateFeedbackRequest'),
                },
              },
            },
            responses: {
              '201': {
                description: 'A record of the feedback',
                content: {
                  'application/json': {
                    schema: schema('Feedback'),
                  },
                },
              },
            },
          },
        },
    },
  });
}
