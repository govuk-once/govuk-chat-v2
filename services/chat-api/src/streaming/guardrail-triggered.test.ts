import { describe, expect, it } from 'vitest';
import { EventType, type BaseEvent } from '@ag-ui/core';
import { guardrailTriggeredIn } from './guardrail-triggered.ts';

function customEvent(name: string, value: unknown): BaseEvent {
  return { type: EventType.CUSTOM, name, value } as BaseEvent;
}

describe('guardrailTriggeredIn', () => {
  it("returns the agent's guardrailTriggered event's value", () => {
    const value = {
      blocked: 'assistant',
      messageIds: ['msg-1'],
      content: 'Answer blocked',
    };

    expect(
      guardrailTriggeredIn(customEvent('guardrailTriggered', value)),
    ).toEqual(value);
  });

  it('returns nothing for other events', () => {
    expect(
      guardrailTriggeredIn(
        customEvent('AgentStopped', { stop_reason: 'max_tokens' }),
      ),
    ).toBeUndefined();
  });

  it("throws for a guardrailTriggered event it can't read", () => {
    expect(() =>
      guardrailTriggeredIn(
        customEvent('guardrailTriggered', { blocked: 'user' }),
      ),
    ).toThrow();
  });
});
