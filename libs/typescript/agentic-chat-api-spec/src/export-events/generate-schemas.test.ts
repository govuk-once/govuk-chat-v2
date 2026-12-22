import { writeFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({ mkdirSync: vi.fn(), writeFileSync: vi.fn() }));

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('./schemas.ts', () => ({
  schemaFileName: (apiVersion: number) => `file-${apiVersion}.json`,
  buildExportSchema: (apiVersion: number) => ({ title: apiVersion }),
}));

const originalArgv = process.argv;

// The script runs as it's imported, so each test imports a fresh copy.
async function runExport(...arguments_: string[]) {
  process.argv = ['node', 'generate-schemas.ts', ...arguments_];
  vi.resetModules();
  await import('./generate-schemas.ts');
}

describe('generate-schemas', () => {
  afterEach(() => {
    process.argv = originalArgv;
    vi.mocked(writeFileSync).mockClear();
  });

  it("writes each supported version's schema to its file in a schemas directory", async () => {
    await runExport('/output');
    const written = vi.mocked(writeFileSync).mock.calls;

    expect(written).toHaveLength(2);
    for (const [index, version] of [2, 3].entries()) {
      const [path, contents] = written[index];
      expect(path).toBe(`/output/schemas/file-${version}.json`);
      expect(JSON.parse(String(contents)).title).toBe(version);
    }
  });

  it('throws without an output directory', async () => {
    await expect(runExport()).rejects.toThrow('No output directory provided');
  });
});
