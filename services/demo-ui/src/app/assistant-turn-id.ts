import type { DataMessagePart, ThreadMessage } from '@assistant-ui/react';
import { z } from 'zod';

// The Chat API ends a run with a CUSTOM event of this name, which assistant-ui
// keeps on the streamed assistant message as a data part.
const TURN_IDS_PART_NAME = 'turnIds';

const TurnIdsSchema = z.object({ assistantTurnId: z.string() });

export function assistantTurnIdPart(
  assistantTurnId: string,
): DataMessagePart<z.infer<typeof TurnIdsSchema>> {
  return { type: 'data', name: TURN_IDS_PART_NAME, data: { assistantTurnId } };
}

export function findAssistantTurnId(
  content: ThreadMessage['content'],
): string | undefined {
  for (const part of content) {
    if (!(part.type === 'data' && part.name === TURN_IDS_PART_NAME)) {
      continue;
    }

    const turnIds = TurnIdsSchema.safeParse(part.data);
    if (turnIds.success) {
      return turnIds.data.assistantTurnId;
    }
  }
  return undefined;
}
