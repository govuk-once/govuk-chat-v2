import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repositoryRoot } from '../constants/environment.ts';
import { getPrivateConfigBucketName } from './bucket-name.ts';

export type GuardrailTopic = bedrock.CfnGuardrail.TopicConfigProperty;

export interface PrivateConfig {
  bucketName: string;
  version: string;
  guardrailTopics: GuardrailTopic[];
}

// PRIVATE_CONFIG_TOPICS_FILE is for builds that deploy nothing that reads the
// topics, such as the synth check and destroying an environment.
export async function loadPrivateConfig(
  region: string,
): Promise<PrivateConfig> {
  const bucketName = getPrivateConfigBucketName();
  const version = pinnedPrivateConfigVersion();
  const topicsFile = process.env.PRIVATE_CONFIG_TOPICS_FILE;

  const guardrailTopics = topicsFile
    ? parseGuardrailTopics(readFileSync(topicsFile, 'utf8'), topicsFile)
    : await fetchGuardrailTopics(bucketName, version, region);

  return { bucketName, version, guardrailTopics };
}

function pinnedPrivateConfigVersion(): string {
  return (
    process.env.PRIVATE_CONFIG_VERSION ||
    readFileSync(
      path.join(repositoryRoot(), 'private-config-version'),
      'utf8',
    ).trim()
  );
}

async function fetchGuardrailTopics(
  bucketName: string,
  version: string,
  region: string,
): Promise<GuardrailTopic[]> {
  const key = `${version}/guardrail/topics.json`;
  const location = `s3://${bucketName}/${key}`;

  let response;
  try {
    response = await new S3Client({ region }).send(
      new GetObjectCommand({ Bucket: bucketName, Key: key }),
    );
  } catch (error) {
    throw new Error(
      `Can't read the guardrail topics from ${location}. Deploying with ` +
        'scripts/dev-cdk-deploy.sh uploads them.',
      { cause: error },
    );
  }
  const body = (await response.Body?.transformToString()) ?? '';
  return parseGuardrailTopics(body, location);
}

function parseGuardrailTopics(
  json: string,
  location: string,
): GuardrailTopic[] {
  const topics: unknown = JSON.parse(json);
  if (!Array.isArray(topics) || topics.length === 0) {
    throw new Error(`No guardrail topics in ${location}`);
  }
  return topics;
}
