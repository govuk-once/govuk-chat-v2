import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAssistantTurnId } from './assistant-turn-id.ts';
import { threadHistory } from './thread-history.ts';

function message(role: 'user' | 'assistant') {
  return { id: crypto.randomUUID(), role, content: 'Some text' };
}

const USER_TURN = {
  id: crypto.randomUUID(),
  sender: 'user',
  messages: [message('user')],
};
const ASSISTANT_TURN = {
  id: crypto.randomUUID(),
  sender: 'assistant',
  messages: [message('assistant'), message('assistant')],
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

async function loadMessages(turns: object[]) {
  fetchMock.mockResolvedValueOnce(Response.json({ turns }));
  const repository = await threadHistory.load();
  return repository.messages.map(({ message }) => message);
}

describe('load', () => {
  it("loads each turn's messages from the turns route in order", async () => {
    const messages = await loadMessages([USER_TURN, ASSISTANT_TURN]);

    expect(fetchMock).toHaveBeenCalledWith('/api/chat/turns');
    expect(messages.map(({ id }) => id)).toEqual(
      [...USER_TURN.messages, ...ASSISTANT_TURN.messages].map(({ id }) => id),
    );
  });

  it("gives the assistant turn's id to its last message only", async () => {
    const messages = await loadMessages([USER_TURN, ASSISTANT_TURN]);

    expect(messages.map(({ content }) => findAssistantTurnId(content))).toEqual(
      [undefined, undefined, ASSISTANT_TURN.id],
    );
  });

  it('marks the assistant turn the end user has given feedback on with their reaction', async () => {
    const turnWithFeedback = {
      ...ASSISTANT_TURN,
      feedback: { reaction: 'negative', createdAt: '2026-09-30T12:01:00.000Z' },
    };

    const messages = await loadMessages([USER_TURN, turnWithFeedback]);

    expect(messages.map(({ metadata }) => metadata.submittedFeedback)).toEqual([
      undefined,
      undefined,
      { type: 'negative' },
    ]);
  });

  it('throws when the turns route fails', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: 'Chat API request failed' }, { status: 500 }),
    );

    await expect(threadHistory.load()).rejects.toThrow(
      'Turns request failed with status 500',
    );
  });
});
