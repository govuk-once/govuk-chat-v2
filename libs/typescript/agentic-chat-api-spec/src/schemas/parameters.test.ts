import { describe, expect, it, vi } from 'vitest';

import type { ApiVersion } from '../api-versions.ts';
import { registeredSchemas } from '../schema-register.ts';
import './parameters.ts';
import { versions } from '../test-utils/api-versions.ts';

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

const apiVersionHeader = (apiVersion: ApiVersion) =>
  registeredSchemas.get(apiVersion)?.get('ApiVersionHeader');

describe('ApiVersionHeader', () => {
  it('is optional for the default version', () => {
    expect(apiVersionHeader(versions.older)?.safeParse(undefined).success).toBe(
      true,
    );
  });

  it('is required for any other version', () => {
    expect(apiVersionHeader(versions.newer)?.safeParse(undefined).success).toBe(
      false,
    );
  });
});
