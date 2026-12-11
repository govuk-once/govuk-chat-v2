#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import {
  getEnvironment,
  getResourceNamePrefix,
  serviceMetadata,
} from '../src/constants/environment.ts';
import { AgenticAnswersAgentStack } from '../src/stacks/agentic-answers-agent-stack.ts';
import { AguiAgentStack } from '../src/stacks/agui-agent-stack.ts';
import { ChatApiStack } from '../src/stacks/chat-api-stack.ts';
import { DemoUiStack } from '../src/stacks/demo-ui-stack.ts';
import { loadPrivateConfig } from '../src/private-config/private-config.ts';

const app = new cdk.App();
const githubToken = process.env.CDK_GITHUB_TOKEN;
if (!githubToken) {
  throw new Error(
    'CDK_GITHUB_TOKEN environment variable is required but was not found.',
  );
}

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION || 'eu-west-1',
};

const privateConfig = await loadPrivateConfig(env.region);

new AguiAgentStack(app, 'AguiAgentStack', {
  env: env,
  environment: getEnvironment(),
  githubToken: githubToken,
  stackName: `${getResourceNamePrefix()}-AguiAgentStack`,
  ...serviceMetadata,
});

const agenticAnswersAgentStack = new AgenticAnswersAgentStack(
  app,
  'AgenticAnswersAgentStack',
  {
    env: env,
    environment: getEnvironment(),
    githubToken: githubToken,
    privateConfig,
    stackName: `${getResourceNamePrefix()}-AgenticAnswersAgentStack`,
    ...serviceMetadata,
  },
);

const chatApiStack = new ChatApiStack(app, 'ChatApiStack', {
  env: env,
  environment: getEnvironment(),
  agentRuntimeArn: agenticAnswersAgentStack.agentRuntimeArn,
  stackName: `${getResourceNamePrefix()}-ChatApiStack`,
  ...serviceMetadata,
});

const demoUiStack = new DemoUiStack(app, 'DemoUiStack', {
  env: env,
  environment: getEnvironment(),
  chatApiUrl: chatApiStack.gatewayUrl,
  cognitoTokenEndpoint: chatApiStack.tokenEndpoint,
  cognitoUserPoolId: chatApiStack.userPoolId,
  cognitoUserPoolArn: chatApiStack.userPoolArn,
  cognitoAppClientId: chatApiStack.appClientId,
  stackName: `${getResourceNamePrefix()}-DemoUiStack`,
  ...serviceMetadata,
});
demoUiStack.addStackDependency(chatApiStack);
