import { z } from 'zod';

import { supportedApiVersions } from '../api-version-helpers.ts';
import type { ApiVersion } from '../api-versions.ts';
import { registeredSchemas } from '../schema-register.ts';
import { agentEventSchemas } from '../schemas/index.ts';

type JsonSchema = z.core.JSONSchema.BaseSchema;

export function schemaFileName(apiVersion: ApiVersion): string {
  return `v${apiVersion}.json`;
}

// One version's agent events, as a JSON Schema document. It defines only the
// schemas the version introduced, and refers to the file of the version that
// introduced each of the rest, so a generator can define each schema once.
export function buildExportSchema(apiVersion: ApiVersion): JsonSchema {
  const schemaReference = (name: string) => {
    const earliest = earliestVersionWithSchema(name, apiVersion);
    const file = earliest === apiVersion ? '' : schemaFileName(earliest);
    return `${file}#/$defs/${name}`;
  };
  const registry = z.registry<{ id: string }>();
  const versionSchemas = registeredSchemas.get(apiVersion);
  if (!versionSchemas) {
    throw new Error(`No schemas registered for ${apiVersion}`);
  }
  for (const [name, schema] of versionSchemas) {
    registry.add(schema, { id: name });
  }
  const { schemas } = z.toJSONSchema(registry, { uri: schemaReference });
  const eventNames = agentEventSchemas(apiVersion).keys().toArray();

  return {
    // Each schema Zod converts says which draft it follows, the same for all.
    $schema: Object.values(schemas)[0]?.$schema,
    anyOf: eventNames.map((name) => ({ $ref: schemaReference(name) })),
    $defs: schemaDefinitionsForVersion(
      eventNames,
      schemas,
      (name) => earliestVersionWithSchema(name, apiVersion) === apiVersion,
    ),
  };
}

// The earliest version from which the same schema has been registered
// without a break, as a version reuses each schema of the one before unless
// it registers its own. Only supported versions are exported, so a schema
// an unsupported version introduced is defined by the first supported one.
function earliestVersionWithSchema(
  name: string,
  apiVersion: ApiVersion,
): ApiVersion {
  const schema = registeredSchemas.get(apiVersion)?.get(name);
  const versions = supportedApiVersions();
  const earlierVersions = versions
    .slice(0, versions.indexOf(apiVersion))
    .toReversed();
  let earliest = apiVersion;
  for (const earlier of earlierVersions) {
    if (registeredSchemas.get(earlier)?.get(name) !== schema) {
      break;
    }
    earliest = earlier;
  }
  return earliest;
}

// The schemas the version introduced that its events reach, following the
// references within its file. The registry holds every schema the version
// has, including ones agents never send, such as Conversation, which a
// generator would otherwise make a class of.
function schemaDefinitionsForVersion(
  eventNames: string[],
  schemas: Record<string, JsonSchema>,
  isIntroducedInVersion: (name: string) => boolean,
): Record<string, JsonSchema> {
  const definitions = new Map<string, JsonSchema>();
  const pending = [...eventNames];
  while (pending.length > 0) {
    const name = pending.shift();
    // Skips a schema that's already been added for this version, or that an
    // earlier version's file defines.
    if (
      name === undefined ||
      definitions.has(name) ||
      !isIntroducedInVersion(name)
    ) {
      continue;
    }
    // Drops the JSON Schema version ($schema), as it's only needed at the
    // start of a file.
    const { $schema: _schema, ...definition } = schemas[name];
    definitions.set(name, definition);
    pending.push(...referencedSchemasInFile(definition));
  }
  return Object.fromEntries(definitions);
}

function referencedSchemasInFile(node: unknown): string[] {
  if (typeof node !== 'object' || node === null) {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) => {
    // A reference without a file name is to a schema in the same file.
    const isSameFileReference =
      key === '$ref' &&
      typeof value === 'string' &&
      value.startsWith('#/$defs/');
    return isSameFileReference
      ? [value.slice('#/$defs/'.length)]
      : referencedSchemasInFile(value);
  });
}
