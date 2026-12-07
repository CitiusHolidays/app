import { LiveStore, openedStore as openedLiveStore, openStoreOrMemory, startStore } from '@citius/data';

import { openDeviceStore } from './storage/device-store';
import { logEvent } from './safe-log';
import { BOOT_KEYS } from './store-keys';

/** Opens the encrypted store and reads the first screen's keys (`BOOT_KEYS`) in one go. */
export async function openAppStore(keys: readonly string[] = BOOT_KEYS): Promise<LiveStore> {
  // Fail closed: without encryption nothing is written to disk.
  const live = new LiveStore(await openStoreOrMemory(openDeviceStore, logEvent), logEvent);
  await live.preload(keys);
  return live;
}

/**
 * Starts opening the store; call it at module load, so the file opens while the rest of the app's
 * code loads instead of after the first render. The store is handed over once `alongside` (other
 * start-up reads the first screen needs) has settled too.
 */
export function startAppStore(alongside: readonly Promise<unknown>[] = [], open: () => Promise<LiveStore> = openAppStore) {
  return startStore(open, alongside);
}

/** The store `ready` resolved to, if it has; null before. */
export const openedStore = openedLiveStore;
