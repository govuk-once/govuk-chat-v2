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
