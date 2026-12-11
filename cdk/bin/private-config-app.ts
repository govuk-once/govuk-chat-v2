#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import {
  getEnvironment,
  getResourceNamePrefix,
  serviceMetadata,
} from '../src/constants/environment.ts';
import { PrivateConfigStack } from '../src/stacks/private-config-stack.ts';

// The private config bucket is its own app, as app.ts reads the guardrail
// topics from it while it builds, so the bucket must exist first.
const app = new cdk.App();

new PrivateConfigStack(app, 'PrivateConfigStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION || 'eu-west-1',
  },
  environment: getEnvironment(),
  stackName: `${getResourceNamePrefix()}-PrivateConfigStack`,
  ...serviceMetadata,
});
