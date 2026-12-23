import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

vi.mock('node:fs', () => ({
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  symlinkSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

vi.mock('../api-version-helpers.ts', () => ({
  allApiVersions: () => [1, 2, 3],
  apiVersionStatus: (apiVersion: number) =>
    apiVersion === 3 ? 'retired' : 'stable',
}));

vi.mock('../api-versions.ts', () => ({ DEFAULT_API_VERSION: 1 }));

vi.mock('./document.ts', () => ({
  buildOpenApiDocument: (apiVersion: number) => ({
    info: { version: String(apiVersion) },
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
  it('clears the openapi directory of earlier documents', async () => {
    await runGenerate();

    expect(rmSync).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: expect.stringMatching(/\/openapi\/$/),
      }),
      { recursive: true, force: true },
    );
  });

  it('creates the openapi directory', async () => {
    await runGenerate();

    expect(mkdirSync).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: expect.stringMatching(/\/openapi\/$/),
      }),
      { recursive: true },
    );
  });

  it("writes each version's document to a file named after it, unless it's retired", async () => {
    const written = await runGenerate();

    expect(written).toHaveLength(2);
    for (const [index, version] of ['1', '2'].entries()) {
      expect(written[index].path).toMatch(
        new RegExp(String.raw`/openapi/v${version}\.yaml$`),
      );
      expect(parse(written[index].contents).info.version).toBe(version);
    }
  });

  it("links default.yaml to the default version's document", async () => {
    await runGenerate();

    expect(symlinkSync).toHaveBeenCalledWith(
      'v1.yaml',
      expect.objectContaining({
        pathname: expect.stringMatching(/\/openapi\/default\.yaml$/),
      }),
    );
  });
});
