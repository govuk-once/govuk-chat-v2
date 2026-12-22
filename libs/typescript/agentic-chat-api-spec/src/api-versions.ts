interface ApiVersionDefinition {
  version: number;
  status: string;
  summary: string;
}

export const V1 = 1;

// ordered oldest to newest
export const API_VERSIONS = [
  { version: V1, status: 'current', summary: 'Initial API spec' },
] as const satisfies readonly ApiVersionDefinition[];

export type ApiVersion = (typeof API_VERSIONS)[number]['version'];

export const DEFAULT_API_VERSION: ApiVersion = V1;
