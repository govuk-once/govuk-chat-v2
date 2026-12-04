import { describe, expect, it } from 'vitest';
import {
  ClientInputHeadersSchema,
  MessageFeedbackBodySchema,
  RunAgentInputSchema,
} from './client-input.ts';
import { componentSchemaViolations } from '../test-utils/openapi-contract.ts';

/* eslint-disable unicorn/no-null -- a JSON request body can hold null */

// Zod validates requests at runtime and openapi.yaml documents them, so
// these check the two agree where JSON schema and Zod differ most readily.
// The handler tests check the same of every request they make.

const UUID = crypto.randomUUID();
const USER_MESSAGE = { id: UUID, role: 'user', content: 'Hello' };

function runAgentInput(overrides: Record<string, unknown>): unknown {
  return {
    threadId: UUID,
    runId: UUID,
    messages: [USER_MESSAGE],
    ...overrides,
  };
}

function isAcceptedByContract(schemaName: string, value: unknown): boolean {
  return componentSchemaViolations(schemaName, value).length === 0;
}

describe('Uuid', () => {
  it.each([
    ['a lowercase UUID', UUID],
    ['an uppercase UUID', UUID.toUpperCase()],
    ['the nil UUID', '00000000-0000-0000-0000-000000000000'],
    ['the max UUID', 'ffffffff-ffff-ffff-ffff-ffffffffffff'],
    ['a version 0 UUID', '12345678-1234-0234-8234-123456789012'],
    ['a UUID with a non-RFC variant', '12345678-1234-4234-c234-123456789012'],
    ['a URN', `urn:uuid:${UUID}`],
    ['a UUID without hyphens', UUID.replaceAll('-', '')],
    ['an empty string', ''],
  ])('is accepted by both or rejected by both for %s', (_, value) => {
    expect(isAcceptedByContract('Uuid', value)).toBe(
      ClientInputHeadersSchema.safeParse({ 'end-user-id': value }).success,
    );
  });
});

describe('RunAgentInput', () => {
  it.each([
    ['a minimal input', runAgentInput({})],
    ['a null state', runAgentInput({ state: null })],
    ['an array state', runAgentInput({ state: [] })],
    ['a null tools', runAgentInput({ tools: null })],
    ['a parentRunId', runAgentInput({ parentRunId: UUID })],
    ['an unknown field', runAgentInput({ extra: true })],
    [
      'whitespace-only content',
      runAgentInput({ messages: [{ ...USER_MESSAGE, content: ' ' }] }),
    ],
    [
      'non-string content',
      runAgentInput({ messages: [{ ...USER_MESSAGE, content: 1 }] }),
    ],
    [
      'a message with an unknown field',
      runAgentInput({ messages: [{ ...USER_MESSAGE, name: 'Alice' }] }),
    ],
    [
      'a developer message',
      runAgentInput({
        messages: [{ ...USER_MESSAGE, role: 'developer' }, USER_MESSAGE],
      }),
    ],
  ])('is accepted by both or rejected by both for %s', (_, value) => {
    expect(isAcceptedByContract('RunAgentInput', value)).toBe(
      RunAgentInputSchema.safeParse(value).success,
    );
  });

  it('is only rejected by Zod when the last message is not from the user, as JSON schema cannot constrain the last item', () => {
    const value = runAgentInput({
      messages: [{ ...USER_MESSAGE, role: 'assistant' }],
    });

    expect(isAcceptedByContract('RunAgentInput', value)).toBe(true);
    expect(RunAgentInputSchema.safeParse(value).success).toBe(false);
  });
});

describe('FeedbackInput', () => {
  it.each([
    ['a positive reaction', { reaction: 'positive' }],
    ['an uppercase reaction', { reaction: 'POSITIVE' }],
    ['a null reaction', { reaction: null }],
    ['an unknown field', { reaction: 'positive', comment: 'Helpful' }],
  ])('is accepted by both or rejected by both for %s', (_, value) => {
    expect(isAcceptedByContract('FeedbackInput', value)).toBe(
      MessageFeedbackBodySchema.safeParse(value).success,
    );
  });
});
