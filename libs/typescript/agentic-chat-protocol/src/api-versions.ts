export interface SupportedApiVersion {
  version:
    `${number}-${number}-${number}` | `${number}-${number}-${number}.${number}`;
  status: string;
  summary: string;
}

export const V2026_12_14 = '2026-12-14';

// ordered oldest to newest
export const SUPPORTED_API_VERSIONS = [
  { version: V2026_12_14, status: 'current', summary: 'Initial API spec' },
] as const satisfies readonly SupportedApiVersion[];

export type ApiVersion = (typeof SUPPORTED_API_VERSIONS)[number]['version'];

export const DEFAULT_API_VERSION: ApiVersion = V2026_12_14;
