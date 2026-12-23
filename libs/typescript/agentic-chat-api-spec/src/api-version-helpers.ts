import {
  type ApiVersionStatus,
  SUPPORTED_API_VERSION_STATUSES,
} from './api-version-statuses.ts';
import { type ApiVersion, API_VERSIONS } from './api-versions.ts';

// Takes the version from a path, with or without its v, such as 'v1' or '1'.
export function parseApiVersion(value: string): ApiVersion | undefined {
  const digits = /^v?(\d+)$/.exec(value)?.[1];
  return allApiVersions().find((version) => String(version) === digits);
}

// Takes a version clients can use from a path, as parseApiVersion does, and
// throws for any other.
export function supportedApiVersion(value: string): ApiVersion {
  const apiVersion = parseApiVersion(value);
  if (
    apiVersion === undefined ||
    !supportedApiVersions().includes(apiVersion)
  ) {
    throw new RangeError(
      `No supported API version in ${JSON.stringify(value)}`,
    );
  }
  return apiVersion;
}

export function allApiVersions(): ApiVersion[] {
  return API_VERSIONS.map((definition) => definition.version);
}

// The versions clients can use, such as to call the API or to send events.
export function supportedApiVersions(): ApiVersion[] {
  const supportedStatuses: readonly ApiVersionStatus[] =
    SUPPORTED_API_VERSION_STATUSES;
  return API_VERSIONS.filter((definition) =>
    supportedStatuses.includes(definition.status),
  ).map((definition) => definition.version);
}

export function apiVersionStatus(apiVersion: ApiVersion): ApiVersionStatus {
  return definitionOf(apiVersion).status;
}

export function apiVersionSummary(apiVersion: ApiVersion): string {
  return definitionOf(apiVersion).summary;
}

function definitionOf(apiVersion: ApiVersion) {
  const definition = API_VERSIONS.find(
    (candidate) => candidate.version === apiVersion,
  );
  if (!definition) {
    throw new RangeError(`Unknown API version: ${apiVersion}`);
  }
  return definition;
}
