import { pointerGet, type ReadonlyJson } from '@hyperjump/json-pointer';
import type { z } from 'zod';

import { type ApiVersion, DEFAULT_API_VERSION } from './api-versions.ts';
import { getSchema, type SchemaOf } from './schemas/index.ts';

interface ComponentBlockWithFallback {
  fallbackContent?:
    z.infer<SchemaOf<'TextContent'>> | z.infer<SchemaOf<'JsonPointer'>>;
}

/**
The text to show in place of a component block, resolving its
fallbackContent against the block if it's a JSON Pointer, as the version's
TextContent. It's undefined if the block has none, or its pointer doesn't lead
to text.
*/
export function resolveFallbackContent(
  block: ComponentBlockWithFallback,
  apiVersion: ApiVersion = DEFAULT_API_VERSION,
): z.infer<SchemaOf<'TextContent'>> | undefined {
  const { fallbackContent } = block;
  if (fallbackContent?.type !== 'jsonPointer') {
    return fallbackContent;
  }

  const textContent = getSchema('TextContent', apiVersion);
  try {
    // The block is parsed from JSON, so it's JSON.
    const target = pointerGet(fallbackContent.pointer, block as ReadonlyJson);
    return textContent.safeParse(target).data;
  } catch {
    // pointerGet throws for a pointer through a value that can't hold others,
    // such as a string.
    return undefined;
  }
}
