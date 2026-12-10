import { describe, expect, it } from 'vitest';
import { assertValidSchemaName } from './schema-name.ts';

describe('assertValidSchemaName', () => {
  it('accepts letters, digits, . - and _', () => {
    expect(() => assertValidSchemaName('Run_Started.v2-1')).not.toThrow();
  });

  it.each(['Run started', 'Run/Started', ''])('rejects %j', (name) => {
    expect(() => assertValidSchemaName(name)).toThrow();
  });
});
