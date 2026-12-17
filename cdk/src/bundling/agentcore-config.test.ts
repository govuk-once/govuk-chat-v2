import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { agentCoreEntrypoint } from './agentcore-config.ts';

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  readFileSync: vi.fn(),
}));

function givenConfig(config: object) {
  vi.mocked(readFileSync).mockReturnValue(JSON.stringify(config));
}

describe('agentCoreEntrypoint', () => {
  it('gives the runtime entrypoint relative to the src directory', () => {
    givenConfig({
      runtimes: [
        { name: 'Other', entrypoint: 'src/other/main.py' },
        { name: 'MyAgent', entrypoint: 'src/my_agent/other_main.py' },
      ],
    });

    expect(agentCoreEntrypoint('my-agent', 'MyAgent')).toBe(
      'my_agent/other_main.py',
    );
  });

  it('throws when there is no runtime with the name', () => {
    givenConfig({ runtimes: [{ name: 'Other', entrypoint: 'src/main.py' }] });

    expect(() => agentCoreEntrypoint('my-agent', 'MyAgent')).toThrow(
      "No MyAgent runtime in my-agent's agentcore.json",
    );
  });
});
