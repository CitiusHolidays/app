import { useEffect, useState } from 'react';

import type { IslandState } from './field-status';

/** How long "Synced" stays after a send lands. */
const SYNCED_MS = 2400;

/**
 * A synced island only for a moment after a send lands: a landing from before the screen opened is
 * old news, even when the queue it is read from loads (or the office is reached) a moment later, as
 * at a cold start. Other states show as long as they hold.
 */
export function useTransientSynced(island: IslandState | null) {
  const [openedAt] = useState(Date.now);
  const syncedAt = island?.kind === 'synced' ? island.at : null;
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => {
    if (syncedAt === null || syncedAt === seen || syncedAt < openedAt) return;
    const timer = setTimeout(() => setSeen(syncedAt), SYNCED_MS);
    return () => clearTimeout(timer);
  }, [openedAt, seen, syncedAt]);
  return syncedAt !== null && (syncedAt === seen || syncedAt < openedAt) ? null : island;
}
