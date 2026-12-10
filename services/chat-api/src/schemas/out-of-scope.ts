import { z } from 'zod';

export const OutOfScopeSchema = z.object({ category: z.string() }).strict();
