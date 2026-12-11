import {
  absentOrExpired,
  cancellationCodes,
  chatRegularRetention,
  epochSeconds,
  threadStore,
} from './thread-store.ts';

export interface ThreadKey {
  endUserId: string;
  userThreadId: string;
}

export interface ResolvedThread {
  systemThreadId: string;
}

export async function lookupThread(
  key: ThreadKey,
): Promise<ResolvedThread | undefined> {
  const { data: mapping } = await threadStore.entities.threadMapping
    .get(key)
    .go({ consistent: true });

  return !mapping || mapping.expiresAt <= epochSeconds(new Date())
    ? undefined
    : { systemThreadId: mapping.systemThreadId };
}

async function refreshExpiry(
  key: ThreadKey,
  systemThreadId: string,
  expiresAt: number,
): Promise<void> {
  const result = await threadStore.transaction
    .write(({ threadMapping, uniqueSystemThreadId }) => [
      threadMapping
        .update(key)
        .set({ expiresAt })
        .where((attribute, operation) =>
          operation.exists(attribute.systemThreadId),
        )
        .commit(),
      uniqueSystemThreadId
        .update({ systemThreadId })
        .set({ expiresAt })
        .where((attribute, operation) =>
          operation.exists(attribute.systemThreadId),
        )
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return;
  }

  const codes = cancellationCodes(result.data);
  // A conflict means another message for this thread is refreshing the same
  // records to the same expiry, so this call returns as if it had.
  if (
    codes.includes('TransactionConflict') &&
    !codes.includes('ConditionalCheckFailed')
  ) {
    return;
  }
  throw new Error(`Thread expiry refresh was cancelled: ${codes.join(', ')}`);
}

// Returns undefined when another call created the thread first.
async function resolveThreadOnce(
  key: ThreadKey,
): Promise<ResolvedThread | undefined> {
  const now = new Date();
  const expiresAt = chatRegularRetention(now);

  const { data: mapping } = await threadStore.entities.threadMapping
    .get(key)
    .go({ consistent: true });

  // TTL deletes expired items up to days late and one record at a time, so
  // an expired record is treated as absent here and overwritten by the create.
  if (mapping && mapping.expiresAt > epochSeconds(now)) {
    await refreshExpiry(key, mapping.systemThreadId, expiresAt);
    return { systemThreadId: mapping.systemThreadId };
  }

  const systemThreadId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const result = await threadStore.transaction
    .write(({ threadMapping, uniqueSystemThreadId }) => [
      threadMapping
        .put({ ...key, systemThreadId, createdAt, expiresAt })
        .where(absentOrExpired(now))
        .commit(),
      uniqueSystemThreadId
        .put({ systemThreadId, endUserId: key.endUserId, createdAt, expiresAt })
        .where(absentOrExpired(now))
        .commit(),
    ])
    .go();

  if (!result.canceled) {
    return { systemThreadId };
  }

  const codes = cancellationCodes(result.data);
  const lostRace =
    codes.includes('ConditionalCheckFailed') ||
    codes.includes('TransactionConflict');
  if (lostRace) {
    return undefined;
  }
  throw new Error(`Thread creation was cancelled: ${codes.join(', ')}`);
}

export async function resolveThread(key: ThreadKey): Promise<ResolvedThread> {
  // A lost create race means the winner's mapping is now there to use, so
  // try once more. A second loss is thrown rather than retried again.
  const resolved =
    (await resolveThreadOnce(key)) ?? (await resolveThreadOnce(key));
  if (!resolved) {
    throw new Error('Thread creation lost a write race twice');
  }
  return resolved;
}
