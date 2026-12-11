#!/usr/bin/env node
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  exportAgentInvokeEventJsonSchemas,
  exportPythonVersions,
} from '../src/python-export.ts';

const [pythonPackageDirectory] = process.argv.slice(2);
if (!pythonPackageDirectory) {
  throw new Error('Usage: sync-python-package.ts <Python package directory>');
}

const schemasDirectory = path.join(pythonPackageDirectory, 'generated_schemas');
// Start empty so schemas of removed events don't linger
rmSync(schemasDirectory, { recursive: true, force: true });
for (const {
  path: schemaPath,
  schema,
} of exportAgentInvokeEventJsonSchemas()) {
  const file = path.join(schemasDirectory, 'invoke_event', schemaPath);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(schema, undefined, 2)}\n`);
}

writeFileSync(
  path.join(pythonPackageDirectory, 'versions.py'),
  exportPythonVersions(),
);
