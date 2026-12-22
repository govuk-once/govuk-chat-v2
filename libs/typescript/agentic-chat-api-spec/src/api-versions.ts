interface SupportedApiVersion {
  version: number;
  status: string;
  summary: string;
}

export const V1 = 1;

// ordered oldest to newest
export const SUPPORTED_API_VERSIONS = [
  { version: V1, status: 'current', summary: 'Initial API spec' },
] as const satisfies readonly SupportedApiVersion[];

type SupportedApiVersions = (typeof SUPPORTED_API_VERSIONS)[number];

export type ApiVersion = SupportedApiVersions['version'];

export type CurrentApiVersion = Extract<
  SupportedApiVersions,
  { status: 'current' }
>['version'];

export const DEFAULT_API_VERSION: ApiVersion = V1;
