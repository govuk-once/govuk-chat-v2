import { randomBytes } from 'node:crypto';
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { chatApiOutputs, demoUiOutputs } from '../environment.ts';
import { DEMO_UI_RUN_CONTEXT } from './demo-ui-run-context.ts';

// The random part may lack a character class that Cognito's default password
// policy requires, so the suffix guarantees one of each.
const randomPassword = (): string =>
  `${randomBytes(24).toString('base64url')}Aa1!`;

async function createTestUser(userPoolId: string): Promise<void> {
  const cognito = new CognitoIdentityProviderClient({});
  const username = `cloud-test-${randomBytes(8).toString('hex')}`;
  const password = randomPassword();

  await cognito.send(
    new AdminCreateUserCommand({
      UserPoolId: userPoolId,
      Username: username,
      MessageAction: 'SUPPRESS',
    }),
  );
  // Set as soon as the user exists, so teardown deletes it even if setting
  // the password fails.
  process.env[DEMO_UI_RUN_CONTEXT.userPoolId] = userPoolId;
  process.env[DEMO_UI_RUN_CONTEXT.username] = username;

  // Permanent skips the forced password change on first sign-in.
  await cognito.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: userPoolId,
      Username: username,
      Password: password,
      Permanent: true,
    }),
  );
  process.env[DEMO_UI_RUN_CONTEXT.password] = password;
}

export default async function demoUiGlobalSetup(): Promise<void> {
  const [{ endpointUrl }, { userPoolId }] = await Promise.all([
    demoUiOutputs(),
    chatApiOutputs(),
  ]);

  process.env[DEMO_UI_RUN_CONTEXT.url] = endpointUrl;

  await createTestUser(userPoolId);
}
