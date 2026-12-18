// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FeedbackOutcome } from './send-feedback.ts';

const MESSAGE_ID = crypto.randomUUID();

interface MessageState {
  id: string;
  metadata: {
    submittedFeedback?: { type: 'positive' | 'negative' };
    custom: { canGiveFeedback?: boolean };
  };
}

function assistantMessage(): MessageState {
  return { id: MESSAGE_ID, metadata: { custom: { canGiveFeedback: true } } };
}

const message: { current: MessageState } = { current: assistantMessage() };
const recordFeedback = vi.fn();
const sendFeedback = vi.fn<() => Promise<FeedbackOutcome>>();

const testEnv = {} as { Feedback: () => React.ReactNode };

beforeAll(async () => {
  vi.doMock('@assistant-ui/react', () => ({
    useAuiState: (selector: (state: { message: MessageState }) => unknown) =>
      selector({ message: message.current }),
  }));
  vi.doMock('./send-feedback.ts', () => ({ sendFeedback }));
  vi.doMock('./conversation-runtime.ts', () => ({
    useRecordFeedback: () => recordFeedback,
  }));
  const feedbackModule = await import('./feedback.tsx');
  testEnv.Feedback = feedbackModule.Feedback;
});

beforeEach(() => {
  message.current = assistantMessage();
});

afterEach(() => {
  cleanup();
});

function renderFeedback(): void {
  render(<testEnv.Feedback />);
}

describe('Feedback', () => {
  it('sends the reaction and marks it given once it is recorded', async () => {
    sendFeedback.mockResolvedValueOnce('recorded');
    renderFeedback();

    fireEvent.click(screen.getByRole('button', { name: 'Not helpful' }));

    await vi.waitFor(() =>
      expect(recordFeedback).toHaveBeenCalledWith(MESSAGE_ID, 'negative'),
    );
    expect(sendFeedback).toHaveBeenCalledWith({
      messageId: MESSAGE_ID,
      reaction: 'negative',
    });
  });

  it('shows an error and leaves feedback ungiven when it is not recorded', async () => {
    sendFeedback.mockResolvedValueOnce('failed');
    renderFeedback();

    fireEvent.click(screen.getByRole('button', { name: 'Helpful' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(recordFeedback).not.toHaveBeenCalled();
  });

  it('shows the reaction given instead of the buttons', () => {
    message.current.metadata.submittedFeedback = { type: 'positive' };
    renderFeedback();

    expect(
      screen.getByRole('img', { name: 'You said this answer was helpful' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing on a message that cannot take feedback yet', () => {
    message.current.metadata.custom = {};
    renderFeedback();

    expect(screen.queryByRole('button')).toBeNull();
  });
});
