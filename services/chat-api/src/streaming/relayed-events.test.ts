import { describe, expect, it } from 'vitest';
import { EventType } from '@ag-ui/core';
import { isRelayed } from './relayed-events.ts';

describe('isRelayed', () => {
  it('relays an event type the agent broadcasts', () => {
    expect(isRelayed({ type: EventType.RUN_STARTED })).toBe(true);
  });

  it('relays a CUSTOM event the agent broadcasts by name', () => {
    expect(
      isRelayed({ type: EventType.CUSTOM, name: 'guardrailTriggered' }),
    ).toBe(true);
  });

  it('drops a CUSTOM event with another name', () => {
    expect(isRelayed({ type: EventType.CUSTOM, name: 'AgentStopped' })).toBe(
      false,
    );
  });

  it('drops an event type the agent does not broadcast', () => {
    expect(isRelayed({ type: EventType.RAW })).toBe(false);
  });
});
