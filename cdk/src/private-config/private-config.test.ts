import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { repositoryRoot } from '../constants/environment.ts';
import { loadPrivateConfig } from './private-config.ts';

const send = vi.fn();

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn().mockImplementation(function () {
    return { send };
  }),
  GetObjectCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
}));

const TOPICS = [{ name: 'A topic', definition: 'About a topic', type: 'DENY' }];
const PLACEHOLDER_TOPICS_FILE = path.join(
  import.meta.dirname,
  'placeholder-guardrail-topics.json',
);

function topicsObject(topics: unknown) {
  return {
    Body: { transformToString: async () => JSON.stringify(topics) },
  };
}

describe('loadPrivateConfig', () => {
  beforeEach(() => {
    vi.stubEnv('PRIVATE_CONFIG_VERSION', undefined);
    vi.stubEnv('PRIVATE_CONFIG_TOPICS_FILE', undefined);
  });

  it('reads the guardrail topics from the bucket at the pinned version', async () => {
    vi.stubEnv('ENVIRONMENT', 'testing');
    send.mockResolvedValueOnce(topicsObject(TOPICS));
    const pinnedVersion = readFileSync(
      path.join(repositoryRoot(), 'private-config-version'),
      'utf8',
    ).trim();

    const privateConfig = await loadPrivateConfig('eu-west-1');

    expect(send).toHaveBeenCalledWith({
      input: {
        Bucket: 'testing-govuk-chat-private-config',
        Key: `${pinnedVersion}/guardrail/topics.json`,
      },
    });
    expect(privateConfig).toEqual({
      bucketName: 'testing-govuk-chat-private-config',
      version: pinnedVersion,
      guardrailTopics: TOPICS,
    });
  });

  it('uses PRIVATE_CONFIG_VERSION over the pinned version', async () => {
    vi.stubEnv('PRIVATE_CONFIG_VERSION', 'abc123');
    send.mockResolvedValueOnce(topicsObject(TOPICS));

    const privateConfig = await loadPrivateConfig('eu-west-1');

    expect(privateConfig.version).toBe('abc123');
    expect(send).toHaveBeenCalledWith({
      input: expect.objectContaining({ Key: 'abc123/guardrail/topics.json' }),
    });
  });

  it('reads the guardrail topics from PRIVATE_CONFIG_TOPICS_FILE instead of the bucket', async () => {
    vi.stubEnv('PRIVATE_CONFIG_TOPICS_FILE', PLACEHOLDER_TOPICS_FILE);

    const privateConfig = await loadPrivateConfig('eu-west-1');

    expect(send).not.toHaveBeenCalled();
    expect(privateConfig.guardrailTopics).toHaveLength(1);
  });

  it('fails when the topics have not been uploaded', async () => {
    vi.stubEnv('PRIVATE_CONFIG_VERSION', 'abc123');
    send.mockRejectedValueOnce(new Error('NoSuchKey'));

    await expect(loadPrivateConfig('eu-west-1')).rejects.toThrow(
      /abc123\/guardrail\/topics\.json/,
    );
  });

  it('fails when there are no topics', async () => {
    send.mockResolvedValueOnce(topicsObject([]));

    await expect(loadPrivateConfig('eu-west-1')).rejects.toThrow(
      'No guardrail topics',
    );
  });
});
