import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildOpenApiYaml, OPENAPI_YAML_PATH } from './document.ts';

describe('buildOpenApiYaml', () => {
  it('matches the committed openapi.yaml', async () => {
    const committed = readFileSync(OPENAPI_YAML_PATH, 'utf8');

    expect(
      await buildOpenApiYaml(),
      'openapi.yaml is out of date. Run scripts/openapi-generate.sh',
    ).toBe(committed);
  });
});
