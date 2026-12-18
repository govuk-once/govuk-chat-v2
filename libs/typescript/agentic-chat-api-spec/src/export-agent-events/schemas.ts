import { z } from 'zod';

import type { ApiVersion } from '../api-versions.ts';
import { agentEventSchemas } from '../schemas/index.ts';

// The union is left unnamed, so a generator names the root rather than
// wrapping it in a model of its own.
export function schemasForExport(apiVersion: ApiVersion) {
  return z.toJSONSchema(
    z.union(agentEventSchemas(apiVersion).values().toArray()),
  );
}
