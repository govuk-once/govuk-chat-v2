import { getResourceNamePrefix } from '../constants/environment.ts';

export const getPrivateConfigBucketName = (): string =>
  `${getResourceNamePrefix()}-private-config`;
