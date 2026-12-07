import type { DataLog } from './log';
import type { KeyValueStore } from './storage/kv';
import type { LiveStore } from './storage/live-store';
import { createMemoryStore } from './storage/memory-store';

/**
 * Opens the app's device store, or a memory store if it cannot be opened. Fail closed: without
 * encryption nothing is written to disk.
 */
export async function openStoreOrMemory(open: () => Promise<KeyValueStore>, log: DataLog): Promise<KeyValueStore> {
  try {
    return await open();
  } catch (error) {
    log('store.open-failed', error);
    return createMemoryStore();
  }
}

/** Stores that have finished opening, so a provider mounted afterwards renders with one at once. */
const opened = new WeakMap<Promise<LiveStore>, LiveStore>();

/**
 * Starts opening the store; call it at module load, so the file opens while the rest of the app's
 * code loads instead of after the first render. The store is handed over once `alongside` (other
 * start-up reads the first screen needs) has settled too.
 */
export function startStore(open: () => Promise<LiveStore>, alongside: readonly Promise<unknown>[] = []) {
  const ready = Promise.all([open(), Promise.allSettled(alongside)]).then(([live]) => live);
  void ready.then((live) => opened.set(ready, live));
  return ready;
}

/** The store `ready` resolved to, if it has; null before. */
export function openedStore(ready: Promise<LiveStore>): LiveStore | null {
  return opened.get(ready) ?? null;
}
