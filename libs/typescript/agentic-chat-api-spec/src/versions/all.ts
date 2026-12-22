import type { z } from 'zod';

import { type ApiVersion, V1 } from '../api-versions.ts';
import { v1 } from './v1.ts';

interface ApiSpec {
  // Each schema with an id, by its id.
  schemas: Record<string, z.ZodType>;
  agentEvent: z.ZodDiscriminatedUnion;
  apiEvent: z.ZodDiscriminatedUnion;
}

// A later version reuses the schemas that haven't changed, such as
// { ...v1.schemas, TextBlock }.
export const apiSpecs = { [V1]: v1 } satisfies Record<ApiVersion, ApiSpec>;
