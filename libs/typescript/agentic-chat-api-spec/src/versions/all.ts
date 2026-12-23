import type { z } from 'zod';

import { type ApiVersion, V1 } from '../api-versions.ts';
import * as v1 from './v1.ts';

// Each version's schemas, by the name they're documented under.
export const schemasByVersion = {
  [V1]: v1.schemas,
} satisfies Record<ApiVersion, Record<string, z.ZodType>>;

// Every event the agent sends, in each version.
export const agentEventByVersion = {
  [V1]: v1.agentEvent,
} satisfies Record<ApiVersion, z.ZodDiscriminatedUnion>;

// Every event the API sends a client, in each version.
export const apiEventByVersion = {
  [V1]: v1.apiEvent,
} satisfies Record<ApiVersion, z.ZodDiscriminatedUnion>;
