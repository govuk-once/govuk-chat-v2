// What each status of an API version promises clients, as its OpenAPI
// document tells them.
export const API_VERSION_STATUSES = {
  draft: "It's still being designed, and isn't available to clients yet.",
  experimental:
    'It may change in breaking ways, or be removed, without notice.',
  stable: "It won't change in breaking ways.",
  deprecated: 'It still works, but will be removed. Move to a newer version.',
  retired: "It's been removed, and no longer works.",
} as const;

export type ApiVersionStatus = keyof typeof API_VERSION_STATUSES;

// The statuses of versions clients can use.
export const SUPPORTED_API_VERSION_STATUSES = [
  'experimental',
  'stable',
  'deprecated',
] as const satisfies readonly ApiVersionStatus[];

export type SupportedApiVersionStatus =
  (typeof SUPPORTED_API_VERSION_STATUSES)[number];
