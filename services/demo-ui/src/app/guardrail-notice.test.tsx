// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { assistantTurnIdPart } from './assistant-turn-id.ts';
import {
  GUARDRAIL_TRIGGERED_PART,
  GuardrailNotice,
  isAssistantMessageBlocked,
} from './guardrail-notice.tsx';

afterEach(() => {
  cleanup();
});

function guardrailTriggeredPart(data: object) {
  return { type: 'data' as const, name: GUARDRAIL_TRIGGERED_PART, data };
}

describe('isAssistantMessageBlocked', () => {
  it('is true for a message with a guardrailTriggered activity for the assistant message', () => {
    expect(
      isAssistantMessageBlocked([
        { type: 'text', text: 'An answer' },
        guardrailTriggeredPart({ blocked: 'assistant', content: 'Blocked' }),
      ]),
    ).toBe(true);
  });

  it('is false for a guardrailTriggered activity for the user message', () => {
    expect(
      isAssistantMessageBlocked([
        { type: 'text', text: 'Blocked' },
        guardrailTriggeredPart({ blocked: 'user', content: 'Blocked' }),
      ]),
    ).toBe(false);
  });

  it('is false for a message without one', () => {
    const turnIdPart = assistantTurnIdPart(crypto.randomUUID());

    expect(
      isAssistantMessageBlocked([
        { type: 'text', text: 'An answer' },
        turnIdPart,
      ]),
    ).toBe(false);
  });

  it('is false for a guardrailTriggered activity it cannot read', () => {
    expect(
      isAssistantMessageBlocked([
        { type: 'text', text: 'An answer' },
        guardrailTriggeredPart({ blocked: 'assistant' }),
      ]),
    ).toBe(false);
  });
});

describe('GuardrailNotice', () => {
  it('shows the guardrail message for a blocked assistant message', () => {
    render(
      <GuardrailNotice
        data={{ blocked: 'assistant', content: 'The answer was blocked.' }}
      />,
    );

    expect(screen.getByText('The answer was blocked.')).toBeDefined();
  });

  it('leaves the guardrail message to the text for a blocked user message', () => {
    render(
      <GuardrailNotice
        data={{ blocked: 'user', content: 'Your message was blocked.' }}
      />,
    );

    expect(screen.queryByText('Your message was blocked.')).toBeNull();
  });

  it('shows nothing for content it cannot read', () => {
    const { container } = render(
      <GuardrailNotice data={{ blocked: 'everyone' }} />,
    );

    expect(container.childNodes).toHaveLength(0);
  });
});
