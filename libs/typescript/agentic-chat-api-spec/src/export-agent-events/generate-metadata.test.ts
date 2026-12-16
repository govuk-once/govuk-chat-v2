import { writeFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({ writeFileSync: vi.fn() }));

vi.mock('../api-versions.ts', () => import('../test-utils/api-versions.ts'));

vi.mock('../schemas/index.ts', () => ({
  agentEventSchemas: (version: number) =>
    new Map([[`EventFromVersion${version}`, {}]]),
}));

const originalArgv = process.argv;

// The script runs as it's imported, so each test imports a fresh copy.
async function runExport(...arguments_: string[]) {
  process.argv = ['node', 'generate-metadata.ts', ...arguments_];
  vi.resetModules();
  await import('./generate-metadata.ts');
}

describe('generate-metadata', () => {
  afterEach(() => {
    process.argv = originalArgv;
    vi.mocked(writeFileSync).mockClear();
  });

  it('writes the default, and each version with its events, to metadata.json', async () => {
    await runExport('/output');
    const [[path, contents]] = vi.mocked(writeFileSync).mock.calls;

    expect(path).toBe('/output/metadata.json');
    expect(JSON.parse(String(contents))).toEqual({
      default: 1,
      versions: [
        { version: 1, events: ['EventFromVersion1'] },
        { version: 2, events: ['EventFromVersion2'] },
        { version: 3, events: ['EventFromVersion3'] },
      ],
    });
  });

  it('throws without an output directory', async () => {
    await expect(runExport()).rejects.toThrow('No output directory provided');
  });
});
