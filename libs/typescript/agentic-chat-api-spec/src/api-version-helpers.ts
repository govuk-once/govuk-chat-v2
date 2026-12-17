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

export function getSupportedApiVersion(version: string) {
  const supported = SUPPORTED_API_VERSIONS.find(
    (candidate) => candidate.version === version,
  );
  if (!supported) {
    throw new UnsupportedApiVersionError(version);
  }
  return supported;
}

export function resolveApiVersion(version?: string): ApiVersion {
  return version
    ? getSupportedApiVersion(version).version
    : DEFAULT_API_VERSION;
}

export function allApiVersions(): ApiVersion[] {
  return SUPPORTED_API_VERSIONS.map((supported) => supported.version);
}

// TODO: narrow the return type to the versions in the range once there's a
// second version. As ApiVersion[], a schema registered with it is typed as
// being in every version, so getSchema's types allow other versions' schemas.
export function apiVersionRange({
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
