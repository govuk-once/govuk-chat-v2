import {
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { DEMO_UI_RUN_CONTEXT } from './demo-ui-run-context.ts';

export default async function demoUiGlobalTeardown(): Promise<void> {
  const userPoolId = process.env[DEMO_UI_RUN_CONTEXT.userPoolId];
  const username = process.env[DEMO_UI_RUN_CONTEXT.username];
  // Playwright runs teardown even when global setup failed before creating
  // the user.
  if (!userPoolId || !username) {
    return;
  }

  const cognito = new CognitoIdentityProviderClient({});
  await cognito.send(
    new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: username }),
  );
}
