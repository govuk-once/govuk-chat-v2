import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repositoryRoot } from '../constants/environment.ts';

interface AgentCoreConfig {
  runtimes: { name: string; entrypoint: string }[];
}

// The AgentCore CLI runs the entrypoint in a package's agentcore.json
// locally, so the deployed runtime reads it from there too, and one change
// switches both. The CLI's entrypoint is relative to the package, but the
// code asset is zipped from its src directory.
export function agentCoreEntrypoint(
  packageName: string,
  runtimeName: string,
): string {
  const packagePath = path.resolve(repositoryRoot(), 'services', packageName);
  const config: AgentCoreConfig = JSON.parse(
    readFileSync(path.join(packagePath, 'agentcore/agentcore.json'), 'utf8'),
  );
  const runtime = config.runtimes.find(({ name }) => name === runtimeName);
  if (!runtime) {
    throw new Error(
      `No ${runtimeName} runtime in ${packageName}'s agentcore.json`,
    );
  }
  return path.relative(
    path.join(packagePath, 'src'),
    path.join(packagePath, runtime.entrypoint),
  );
}
