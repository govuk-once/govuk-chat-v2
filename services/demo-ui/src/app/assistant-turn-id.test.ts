import { describe, expect, it } from 'vitest';
import {
  assistantTurnIdPart,
  findAssistantTurnId,
} from './assistant-turn-id.ts';

const TURN_ID = crypto.randomUUID();

describe('findAssistantTurnId', () => {
  it('finds the assistant turn id in the turn ids part', () => {
    const content = [
      { type: 'text', text: 'SSP is...' },
      assistantTurnIdPart(TURN_ID),
    ] as const;

    expect(findAssistantTurnId(content)).toBe(TURN_ID);
  });

  it('finds nothing when the message has no turn ids part', () => {
    expect(findAssistantTurnId([{ type: 'text', text: 'SSP is...' }])).toBe(
      undefined,
    );
  });

  it('ignores a turn ids part without an assistant turn id', () => {
    const content = [
      { type: 'data', name: 'turnIds', data: { userTurnId: TURN_ID } },
    ] as const;

    expect(findAssistantTurnId(content)).toBe(undefined);
  });
});
