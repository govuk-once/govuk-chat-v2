import type {
  ApiVersionStatus,
  SupportedApiVersionStatus,
} from './api-version-statuses.ts';

interface ApiVersionDefinition {
  version: number;
  status: ApiVersionStatus;
  summary: string;
}

export const V1 = 1;

// ordered oldest to newest
export const API_VERSIONS = [
  { version: V1, status: 'experimental', summary: 'Initial API spec' },
] as const satisfies readonly ApiVersionDefinition[];

export type ApiVersion = (typeof API_VERSIONS)[number]['version'];

type SupportedApiVersion = Extract<
  (typeof API_VERSIONS)[number],
  { status: SupportedApiVersionStatus }
>['version'];

export const DEFAULT_API_VERSION = V1 satisfies SupportedApiVersion;

export type DefaultApiVersion = typeof DEFAULT_API_VERSION;
