import { createDocument } from 'zod-openapi';

import type { ApiVersion } from '../api-versions.ts';
import { apiVersionSchemas, fetchSchema } from '../schemas/index.ts';

export function buildOpenApiDocument(apiVersion: ApiVersion) {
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
