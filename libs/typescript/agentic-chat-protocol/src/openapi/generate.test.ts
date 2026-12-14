import { mkdirSync, writeFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

vi.mock('node:fs', () => ({ mkdirSync: vi.fn(), writeFileSync: vi.fn() }));

vi.mock('../api-version-helpers.ts', () => ({
  allApiVersions: () => ['2000-01-01', '2000-02-01'],
}));

vi.mock('./document.ts', () => ({
  buildOpenApiDocument: (apiVersion: string) => ({
    info: { version: apiVersion },
  }),
}));

// The script runs as it's imported, so each test imports a fresh copy.
async function runGenerate() {
  vi.resetModules();
  await import('./generate.ts');
  return vi.mocked(writeFileSync).mock.calls.map(([path, contents]) => ({
    path: String(path),
    contents: String(contents),
  }));
}

describe('generate', () => {
  it('creates the openapi directory', async () => {
    await runGenerate();

    expect(mkdirSync).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: expect.stringMatching(/\/openapi\/$/),
      }),
      { recursive: true },
    );
  });

  it("writes each version's document to a file named after it", async () => {
    const written = await runGenerate();

    expect(written).toHaveLength(2);
    for (const [index, version] of ['2000-01-01', '2000-02-01'].entries()) {
      expect(written[index].path).toMatch(
        new RegExp(String.raw`/openapi/${version}\.yaml$`),
      );
      expect(parse(written[index].contents).info.version).toBe(version);
    }
  });
});
