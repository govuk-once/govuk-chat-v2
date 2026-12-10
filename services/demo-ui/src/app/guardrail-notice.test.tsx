// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { assistantTurnIdPart } from './assistant-turn-id.ts';
import {
  GUARDRAIL_TRIGGERED_PART,
  GuardrailNotice,
  hasGuardrailTriggered,
} from './guardrail-notice.tsx';

afterEach(() => {
  cleanup();
});

describe('hasGuardrailTriggered', () => {
  it('is true for a message with a guardrailTriggered activity', () => {
    expect(
      hasGuardrailTriggered([
        { type: 'text', text: 'Blocked' },
        {
          type: 'data',
          name: GUARDRAIL_TRIGGERED_PART,
          data: { blocked: 'user', content: 'Blocked' },
        },
      ]),
    ).toBe(true);
  });

  it('is false for a message without one', () => {
    const turnIdPart = assistantTurnIdPart(crypto.randomUUID());

    expect(
      hasGuardrailTriggered([{ type: 'text', text: 'An answer' }, turnIdPart]),
    ).toBe(false);
  });

  it('is false for a guardrailTriggered activity it cannot read', () => {
    expect(
      hasGuardrailTriggered([
        { type: 'text', text: 'An answer' },
        { type: 'data', name: GUARDRAIL_TRIGGERED_PART, data: {} },
      ]),
    ).toBe(false);
  });
});

describe('GuardrailNotice', () => {
  it('shows the guardrail message', () => {
    render(
      <GuardrailNotice
        data={{ blocked: 'user', content: 'Your message was blocked.' }}
      />,
    );

    expect(screen.getByText('Your message was blocked.')).toBeDefined();
  });

  it('shows nothing for content it cannot read', () => {
    const { container } = render(
      <GuardrailNotice data={{ blocked: 'everyone' }} />,
    );

    expect(container.childNodes).toHaveLength(0);
  });
});
