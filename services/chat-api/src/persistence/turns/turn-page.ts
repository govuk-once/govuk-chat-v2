import type { CollectionItem } from 'electrodb';
import { threadStore } from '../thread-store.ts';
import { readTurnFeedback, type TurnFeedback } from '../feedback.ts';
import { TurnCursor } from '../../schemas/turn-cursor.ts';
import type {
  AssistantTurnMessages,
  UserTurnMessages,
} from '../../schemas/turn-messages.ts';

interface TurnPosition {
  turnId: string;
  createdAt: string;
}

export type StoredTurn =
  | (TurnPosition & { sender: 'user'; messages: UserTurnMessages })
  | (TurnPosition & {
      sender: 'assistant';
      messages: AssistantTurnMessages;
      feedback?: TurnFeedback;
    });

export interface TurnPage {
  turns: StoredTurn[];
  earlier?: TurnCursor;
  later?: TurnCursor;
}

type Order = 'asc' | 'desc';

export const TURN_PAGE_SIZE = 100;

function queryFrom(systemThreadId: string, from?: TurnCursor) {
  const query = threadStore.collections.threadTurns({ systemThreadId });
  if (!from) {
    return query;
  }
  const { createdAt, turnId } = from;
  // ElectroDB's lt has no lower bound, so a page reaching the first turn
  // would read on through other entities' gsi1 items. Starting the range at
  // the collection's prefix stops it there.
  return from.direction === 'before'
    ? query.between({ createdAt: '' }, { createdAt, turnId })
    : query.gt({ createdAt, turnId });
}

function compareStrings(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function orderByTurnPosition(order: Order) {
  const direction = order === 'asc' ? 1 : -1;
  return (a: TurnPosition, b: TurnPosition): number =>
    direction *
    (compareStrings(a.createdAt, b.createdAt) ||
      compareStrings(a.turnId, b.turnId));
}

function toStoredTurns({
  userTurn,
  assistantTurn,
}: CollectionItem<typeof threadStore, 'threadTurns'>): StoredTurn[] {
  return [
    ...userTurn.map(({ turnId, createdAt, messages }) => ({
      turnId,
      createdAt,
      sender: 'user' as const,
      messages,
    })),
    ...assistantTurn.map(({ turnId, createdAt, messages }) => ({
      turnId,
      createdAt,
      sender: 'assistant' as const,
      messages,
    })),
  ];
}

interface TurnBatch {
  turns: StoredTurn[];
  cursor: string | undefined;
}

async function queryTurnBatch(
  systemThreadId: string,
  from: TurnCursor | undefined,
  order: Order,
  cursor: string | undefined,
): Promise<TurnBatch> {
  const response = await queryFrom(systemThreadId, from).go({
    order,
    limit: TURN_PAGE_SIZE + 1,
    cursor,
  });
  const turns = toStoredTurns(response.data);

  // gt compares against the cursor's key, which stops short of the entity
  // suffix every stored key ends with, so a forward page reads the cursor's
  // own turn too.
  return {
    turns:
      from?.direction === 'after'
        ? turns.filter(({ turnId }) => turnId !== from.turnId)
        : turns,
    cursor: response.cursor ?? undefined,
  };
}

// One query can return fewer turns than it asks for while the thread has
// more, as DynamoDB stops reading at 1 MB, and a forward page drops the
// cursor's turn. ElectroDB 3.9.3 doesn't apply count to a collection query,
// and passing it reads the whole thread. So this queries again until it has
// one more turn than a page, or the thread runs out. Each response groups
// its turns by entity, so they come back out of order.
async function queryTurnsForPage(
  systemThreadId: string,
  from: TurnCursor | undefined,
  order: Order,
): Promise<StoredTurn[]> {
  const turns: StoredTurn[] = [];
  let cursor: string | undefined;

  do {
    const batch = await queryTurnBatch(systemThreadId, from, order, cursor);
    turns.push(...batch.turns);
    cursor = batch.cursor;
  } while (cursor !== undefined && turns.length <= TURN_PAGE_SIZE);

  return turns;
}

// Takes the turns in the order they were read, nearest the cursor first, so
// the slice keeps the turns next to it. A backward page is then put back
// oldest first.
function toTurnPage(
  turnsInReadOrder: StoredTurn[],
  from: TurnCursor | undefined,
): TurnPage {
  const isAscending = from?.direction === 'after';
  const hasMoreInPagedDirection = turnsInReadOrder.length > TURN_PAGE_SIZE;
  const page = turnsInReadOrder.slice(0, TURN_PAGE_SIZE);
  const turns = isAscending ? page : page.toReversed();

  const oldest = turns.at(0);
  const newest = turns.at(-1);
  if (!oldest || !newest) {
    return { turns };
  }

  // A page reached from a cursor always has the cursor's turn on the side
  // it came from, so only the paged direction needs the extra read.
  const hasEarlier = isAscending || hasMoreInPagedDirection;
  const hasLater =
    from !== undefined && (!isAscending || hasMoreInPagedDirection);

  return {
    turns,
    ...(hasEarlier && { earlier: TurnCursor.before(oldest) }),
    ...(hasLater && { later: TurnCursor.after(newest) }),
  };
}

async function withFeedback(
  systemThreadId: string,
  turns: StoredTurn[],
): Promise<StoredTurn[]> {
  const assistantTurnIds = turns
    .filter(({ sender }) => sender === 'assistant')
    .map(({ turnId }) => turnId);
  const feedbackByTurnId = await readTurnFeedback(
    systemThreadId,
    assistantTurnIds,
  );
  return turns.map((turn) => {
    const feedback = feedbackByTurnId.get(turn.turnId);
    return feedback ? { ...turn, feedback } : turn;
  });
}

export async function getTurnPage(
  systemThreadId: string,
  from?: TurnCursor,
): Promise<TurnPage> {
  const order = from?.direction === 'after' ? 'asc' : 'desc';
  const turns = await queryTurnsForPage(systemThreadId, from, order);
  const page = toTurnPage(turns.toSorted(orderByTurnPosition(order)), from);

  return { ...page, turns: await withFeedback(systemThreadId, page.turns) };
}
