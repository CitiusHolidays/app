import { openDeviceStore } from './storage/device-store';
import type { KeyValueStore } from './storage/kv';
import { LiveStore } from './storage/live-store';
import { createMemoryStore } from './storage/memory-store';
import { logEvent } from './safe-log';
import { BOOT_KEYS } from './store-keys';

/** Opens the encrypted store and reads the first screen's keys (`BOOT_KEYS`) in one go. */
export async function openAppStore(keys: readonly string[] = BOOT_KEYS): Promise<LiveStore> {
  let store: KeyValueStore;
  try {
    store = await openDeviceStore();
  } catch (error) {
    // Fail closed: without encryption nothing is written to disk.
    logEvent('store.open-failed', error);
    store = createMemoryStore();
  }
  const live = new LiveStore(store);
  await live.preload(keys);
  return live;
}

/** Stores that have finished opening, so a provider mounted afterwards renders with one at once. */
const opened = new WeakMap<Promise<LiveStore>, LiveStore>();

/**
 * Starts opening the store; call it at module load, so the file opens while the rest of the app's
 * code loads instead of after the first render. The store is handed over once `alongside` (other
 * start-up reads the first screen needs) has settled too.
 */
export function startAppStore(alongside: readonly Promise<unknown>[] = [], open: () => Promise<LiveStore> = openAppStore) {
  const ready = Promise.all([open(), Promise.allSettled(alongside)]).then(([live]) => live);
  void ready.then((live) => opened.set(ready, live));
  return ready;
}

/** The store `ready` resolved to, if it has; null before. */
export function openedStore(ready: Promise<LiveStore>): LiveStore | null {
  return opened.get(ready) ?? null;
}
