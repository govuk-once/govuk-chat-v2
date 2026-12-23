import type { MiddlewareObj, Request } from '@middy/core';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import {
  supportedApiVersion,
  type ApiVersion,
} from '@govuk-chat-v2/agentic-chat-api-spec';

export interface ApiVersionEvent {
  apiVersion: ApiVersion;
}

// Resolves the version from the route API Gateway matched, as in
// /agentic-chat/v1/conversations, before anything that validates the request,
// as which schemas apply depends on it. There's a route for each supported
// version, so one without a version means the routes are wrong, not the
// request.
export function apiVersionResolver(): MiddlewareObj<
  APIGatewayProxyEvent & ApiVersionEvent
> {
  return {
    before: (request: Request<APIGatewayProxyEvent & ApiVersionEvent>) => {
      const { resource } = request.event;
      request.event.apiVersion = supportedApiVersion(
        resource.split('/', 3)[2] ?? '',
      );
    },
  };
}
