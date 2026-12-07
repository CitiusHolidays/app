import { type LiveStore, useLiveValue } from '@citius/data';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { openedStore } from './app-store-boot';

interface AppStoreValue {
  live: LiveStore;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

/** The app's store, once `store` (from `startAppStore`) has opened; `fallback` shows until then. */
export function AppStoreProvider({ children, fallback, store }: { children: ReactNode; fallback: ReactNode; store: Promise<LiveStore> }) {
  const [live, setLive] = useState<LiveStore | null>(() => openedStore(store));
  useEffect(() => {
    if (live) return;
    let active = true;
    void store.then((value) => {
      if (active) setLive(value);
    });
    return () => {
      active = false;
    };
  }, [live, store]);
  const value = useMemo(() => (live ? { live } : null), [live]);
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
 * written through to the encrypted store on each change. `loaded` is false until the first read;
 * `BOOT_KEYS` are read before the first render, so they are loaded from the start.
 */
export function useStoredValue<T>(key: string | null, initial: T) {
  const { live } = useAppStore();
  return useLiveValue(live, key, initial);
}
