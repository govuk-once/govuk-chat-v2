import { type ApiVersion, SUPPORTED_API_VERSIONS } from './api-versions.ts';

// Takes the version from a path, with or without its v, such as 'v1' or '1'.
export function parseApiVersion(value: string): ApiVersion | undefined {
  const digits = /^v?(\d+)$/.exec(value)?.[1];
  return allApiVersions().find((version) => String(version) === digits);
}

export function allApiVersions(): ApiVersion[] {
  return SUPPORTED_API_VERSIONS.map((supported) => supported.version);
}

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
    throw new RangeError(`Unsupported API version: ${version}`);
  }
  return position;
}
