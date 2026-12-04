import type { APIGatewayProxyResult } from 'aws-lambda';
import type { z } from 'zod';

/**
Builds a JSON response whose body has been parsed with the schema the
OpenAPI document describes it with, so a body that has drifted from the
document fails as a 500 rather than reaching the client.
*/
export function buildJsonResponse<S extends z.ZodType>(
  statusCode: number,
  schema: S,
  body: z.input<S>,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(schema.parse(body)),
  };
}
