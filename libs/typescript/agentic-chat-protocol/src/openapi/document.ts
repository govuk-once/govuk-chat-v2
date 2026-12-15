import { z } from 'zod';
import { createDocument } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { apiVersionSchemas, fetchSchema } from '../schemas/index.ts';

export function buildOpenApiDocument(apiVersion: ApiVersion) {
  const conversationId = z.uuid().meta({ id: 'ConversationId' });

  return createDocument({
    openapi: '3.2.0',
    info: { title: 'GOV.UK Chat - Agentic Chat API', version: apiVersion },
    paths: {
      '/agentic-chat/conversations': {
        post: {
          summary: 'Create a conversation',
          requestBody: {
            content: {
              'application/json': {
                schema: fetchSchema('CreateConversationRequest', apiVersion),
              },
            },
          },
          responses: {
            '201': {
              description: 'The conversation created.',
              content: {
                'application/json': {
                  schema: fetchSchema('Conversation', apiVersion),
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
            path: z.object({ conversationId }),
          },
          responses: {
            '200': {
              description: 'The conversation.',
              content: {
                'application/json': {
                  schema: fetchSchema('Conversation', apiVersion),
                },
              },
            },
          },
        },
      },
    },
    components: { schemas: apiVersionSchemas(apiVersion) },
  });
}
