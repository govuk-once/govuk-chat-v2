import { cookies } from 'next/headers';
import { readConversationId } from './api/chat/cookies.ts';
import { Chat } from './chat.tsx';

export default async function Home() {
  // The conversation cookie is only set once a message has been sent, and
  // "New conversation" clears it, so without one there is no history to load.
  const conversationId = readConversationId(await cookies());

  return <Chat isNewConversation={conversationId === undefined} />;
}
