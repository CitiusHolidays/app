import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { openedStore } from './app-store-boot';
import type { LiveStore } from './storage/live-store';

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
  const snapshot = useSyncExternalStore(
    (listener) => (key ? live.subscribe(key, listener) : () => undefined),
    () => (key ? live.snapshot(key) : undefined)
  );
  useEffect(() => {
    if (key) live.ensureLoaded(key);
  }, [key, live]);
  // The fallback is fixed on first render, so `update` keeps one identity per key.
  const [fallback] = useState(() => initial);
  const loaded = snapshot !== undefined;
  const value = (loaded && snapshot.value !== null ? snapshot.value : fallback) as T;
  /** Updates every reader at once; the promise settles when the value is on disk. */
  const update = useCallback(
    (next: T | ((previous: T) => T)): Promise<void> => {
      if (!key) return Promise.resolve();
      const current = live.snapshot(key);
      const base = (current && current.value !== null ? current.value : fallback) as T;
      const resolved = typeof next === 'function' ? (next as (previous: T) => T)(base) : next;
      return live.set(key, resolved);
    },
    [fallback, key, live]
  );
  return [value, update, loaded] as const;
}
