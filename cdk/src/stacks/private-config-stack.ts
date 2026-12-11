import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { isEphemeralEnvironment } from '../constants/environment.ts';
import { getPrivateConfigBucketName } from '../private-config/bucket-name.ts';

export interface PrivateConfigStackProps extends cdk.StackProps {
  serviceName: string;
  teamName: string;
  repositoryUrl: string;
  environment: string;
}

export class PrivateConfigStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: PrivateConfigStackProps) {
    super(scope, id, props);

    cdk.Tags.of(this).add('ServiceName', props.serviceName);
    cdk.Tags.of(this).add('TeamName', props.teamName);
    cdk.Tags.of(this).add('RepositoryUrl', props.repositoryUrl);
    cdk.Tags.of(this).add('Environment', props.environment);

    const bucket = new s3.Bucket(this, 'Bucket', {
      bucketName: getPrivateConfigBucketName(),
      versioned: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      ...(isEphemeralEnvironment()
        ? { removalPolicy: cdk.RemovalPolicy.DESTROY, autoDeleteObjects: true }
        : { removalPolicy: cdk.RemovalPolicy.RETAIN }),
    });

    new cdk.CfnOutput(this, 'BucketName', { value: bucket.bucketName });
  }
}
