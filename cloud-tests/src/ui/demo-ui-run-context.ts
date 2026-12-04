// Playwright runs global setup and teardown in a different process from the
// tests, so setup passes on what it created through environment variables.
export const DEMO_UI_RUN_CONTEXT = {
  url: 'CLOUD_TEST_DEMO_UI_URL',
  userPoolId: 'CLOUD_TEST_DEMO_UI_USER_POOL_ID',
  username: 'CLOUD_TEST_DEMO_UI_USERNAME',
  password: 'CLOUD_TEST_DEMO_UI_PASSWORD',
} as const;

export function requireDemoUiRunContext(
  key: keyof typeof DEMO_UI_RUN_CONTEXT,
): string {
  const value = process.env[DEMO_UI_RUN_CONTEXT[key]];
  if (!value) {
    throw new Error(
      `${DEMO_UI_RUN_CONTEXT[key]} is not set; Demo UI global setup sets it`,
    );
  }
  return value;
}
