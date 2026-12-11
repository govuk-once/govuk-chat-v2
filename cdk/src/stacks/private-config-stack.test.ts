import * as cdk from 'aws-cdk-lib';
import baseContext from '../../cdk.json' with { type: 'json' };
import { Tags, Template } from 'aws-cdk-lib/assertions';
import { describe, it, vi } from 'vitest';
import { PrivateConfigStack } from './private-config-stack.ts';

describe('PrivateConfigStack', () => {
  const baseProps = {
    serviceName: 'govuk-chat',
    teamName: 'chat',
    repositoryUrl: 'https://example.com/repo',
    environment: 'testing',
  };

  function createStack() {
    const app = new cdk.App({ context: baseContext });
    return new PrivateConfigStack(app, 'TestStack', baseProps);
  }

  it('sets common tags', () => {
    Tags.fromStack(createStack()).hasValues({
      ServiceName: baseProps.serviceName,
      TeamName: baseProps.teamName,
      RepositoryUrl: baseProps.repositoryUrl,
      Environment: baseProps.environment,
    });
  });

  it('outputs the bucket name', () => {
    Template.fromStack(createStack()).hasOutput('BucketName', {});
  });

  it('retains the bucket for non-ephemeral environments', () => {
    vi.stubEnv('ENVIRONMENT', 'prod');

    const template = Template.fromStack(createStack());

    template.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain' });
    template.resourceCountIs('Custom::S3AutoDeleteObjects', 0);
  });

  it('deletes the bucket and its objects for ephemeral environments', () => {
    const template = Template.fromStack(createStack());

    template.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Delete' });
    template.resourceCountIs('Custom::S3AutoDeleteObjects', 1);
  });
});
