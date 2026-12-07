import { type KeyValueStore, LiveStore, openStoreOrMemory, useLiveCollection, useLiveValue } from '@citius/data';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

import { openDeviceStore } from './storage/device-store';
import { logEvent } from './safe-log';

interface AppStoreValue {
  live: LiveStore;
  /** False when nothing survives a restart (no SQLCipher in this build, or the web preview). */
  persistent: boolean;
  store: KeyValueStore;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [value, setValue] = useState<AppStoreValue | null>(null);
  useEffect(() => {
    let active = true;
    // Fail closed: without encryption nothing is written to disk.
    void openStoreOrMemory(openDeviceStore, logEvent).then((store) => {
      if (active) setValue({ live: new LiveStore(store, logEvent), persistent: store.encrypted, store });
    });
    return () => {
      active = false;
    };
  }, []);
  if (!value) {
    return fallback;
  }
  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore() {
  const value = useContext(AppStoreContext);
  if (!value) {
    throw new Error('useAppStore needs AppStoreProvider');
  }
  return value;
}

/**
 * A JSON value in the store, shared live between every screen that reads the same key and
 * written through to the encrypted store on each change. `loaded` is false until the first read.
 */
export function useStoredValue<T>(key: string | null, initial: T) {
  const { live } = useAppStore();
  return useLiveValue(live, key, initial);
}

/**
 * Every value stored under a key prefix, one row per item, read in one query and shared live
 * between readers. Write a row with `live.set(key, value)` and remove one with `live.remove(key)`:
 * a change touches only its own row. `loaded` is false until the first read.
 */
export function useStoredCollection<T>(prefix: string | null) {
  const { live } = useAppStore();
  return useLiveCollection<T>(live, prefix);
}
