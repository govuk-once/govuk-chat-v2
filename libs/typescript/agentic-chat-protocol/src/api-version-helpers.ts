import {
  type ApiVersion,
  DEFAULT_API_VERSION,
  SUPPORTED_API_VERSIONS,
} from './api-versions.ts';

export class UnsupportedApiVersionError extends Error {
  readonly version: string;

  constructor(version: string) {
    super(`Unsupported API version: ${version}`);
    this.name = 'UnsupportedApiVersionError';
    this.version = version;
  }
}

export function isSupportedApiVersion(version: string): version is ApiVersion {
  return SUPPORTED_API_VERSIONS.some(
    (supported) => supported.version === version,
  );
}

export function fetchSupportedApiVersion(version: string) {
  const supported = SUPPORTED_API_VERSIONS.find(
    (candidate) => candidate.version === version,
  );
  if (!supported) {
    throw new UnsupportedApiVersionError(version);
  }
  return supported;
}

export function identifyRequestedApiVersion(version?: string): ApiVersion {
  return version
    ? fetchSupportedApiVersion(version).version
    : DEFAULT_API_VERSION;
}

export function allApiVersions(): ApiVersion[] {
  return SUPPORTED_API_VERSIONS.map((supported) => supported.version);
}

export function apiVersions({
  first,
  last,
}: {
  first?: ApiVersion;
  last?: ApiVersion;
}): ApiVersion[] {
  const versions = allApiVersions();
  const start = first === undefined ? 0 : positionOf(versions, first);
  const end =
    last === undefined ? versions.length - 1 : positionOf(versions, last);
  if (start > end) {
    throw new RangeError(`API version ${first} is later than ${last}`);
  }
  return versions.slice(start, end + 1);
}

function positionOf(versions: ApiVersion[], version: ApiVersion): number {
  const position = versions.indexOf(version);
  if (position === -1) {
    throw new UnsupportedApiVersionError(version);
  }
  return position;
}

export function oldestApiVersion(versions: ApiVersion[]): ApiVersion {
  const oldest = allApiVersions().find((version) => versions.includes(version));
  if (!oldest) {
    throw new Error(`No supported API versions in: ${versions.join(', ')}`);
  }
  return oldest;
}

// Writes a version the way its constant is named, e.g. V2026_12_14.
export function constantizeApiVersion(version: ApiVersion): string {
  return `V${version.replaceAll(/[-.]/g, '_')}`;
}
