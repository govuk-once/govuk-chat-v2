import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildOpenApiYaml } from './document.ts';

describe('buildOpenApiYaml', () => {
  it('matches the committed openapi.yaml', () => {
    const committed = readFileSync(
      new URL('../../openapi.yaml', import.meta.url),
      'utf8',
    );

    expect(
      buildOpenApiYaml(),
      'openapi.yaml is out of date. Run scripts/openapi-generate.sh',
    ).toBe(committed);
  });
});
