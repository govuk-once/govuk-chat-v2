import type { z } from 'zod';

import { allApiVersions } from '../api-version-helpers.ts';
import { registeredSchemas } from '../schema-register.ts';
import { agentEventSchemas, apiEventSchemas } from '../schemas/index.ts';

const HEADER = `// This is an auto-generated file - DO NOT EDIT BY HAND!
// It records which schemas are registered for each API version, so their
// types can be looked up. Regenerate it with scripts/generate-schema-types.sh
`;

// Writes the registry as types, naming each schema by what schemas/all.ts
// exports it as.
export function buildSchemaTypesSource(
  schemaExports: Record<string, unknown>,
): string {
  const exportNames = new Map(
    Object.entries(schemaExports).map(([name, value]) => [value, name]),
  );
  const typeOf = (schema: z.ZodType) => {
    const exportName = exportNames.get(schema);
    if (exportName === undefined) {
      throw new Error(
        `Schema ${String(schema.meta()?.id)} isn't exported from schemas/all.ts`,
      );
    }
    return `typeof schemas.${exportName}`;
  };
  const union = (schemas: Iterable<z.ZodType>) =>
    [...schemas].map((schema) => typeOf(schema)).join(' | ') || 'never';

  const schemasByName = new Map<string, string[]>();
  for (const [version, schemas] of registeredSchemas) {
    for (const [name, schema] of schemas) {
      const versions = schemasByName.get(name) ?? [];
      versions.push(`${version}: ${typeOf(schema)}`);
      schemasByName.set(name, versions);
    }
  }

  const schemaLines = [...schemasByName]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([name, versions]) => `  ${name}: { ${versions.join('; ')} };`);

  const eventLines = allApiVersions().map(
    (version) => `  ${version}: {
    agent: ${union(agentEventSchemas(version).values())};
    api: ${union(apiEventSchemas(version).values())};
  };`,
  );

  return `${HEADER}
import type * as schemas from './all.ts';

// Each registered schema, by its name and then the API versions it's in.
export interface SchemasByName {
${schemaLines.join('\n')}
}

// The events each emitter sends, by API version.
export interface EventsByVersion {
${eventLines.join('\n')}
}
`;
}
