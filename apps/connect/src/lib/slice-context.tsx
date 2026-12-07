import { createContext, type ReactNode, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react';

interface SliceStore<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
}

function createSliceStore<T>(initial: T): SliceStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Picks `keys` from a value, returning the previous pick while none of those fields changed. */
function createSlicer<T extends object>() {
  let last: Partial<T> | null = null;
  let lastKeys = '';
  return (value: T, keys: readonly (keyof T)[]) => {
    const keyList = keys.join('|');
    if (last && keyList === lastKeys && keys.every((key) => Object.is(last?.[key], value[key]))) {
      return last;
    }
    const next: Partial<T> = {};
    for (const key of keys) next[key] = value[key];
    last = next;
    lastKeys = keyList;
    return next;
  };
}

/**
 * A context whose consumers name the fields they read, `useSlice('gate', 'online')`, and re-render
 * only when one of those fields changes, not whenever anything in the provider does. Called with no
 * fields it returns the whole value and re-renders on every change, like a plain context.
 */
export function createSliceContext<T extends object>(missingProvider: string) {
  const Context = createContext<SliceStore<T> | null>(null);

  function Provider({ children, value }: { children: ReactNode; value: T }) {
    const [store] = useState(() => createSliceStore(value));
    // Published before paint, so a consumer never shows a frame behind its provider.
    useLayoutEffect(() => store.set(value), [store, value]);
    return <Context.Provider value={store}>{children}</Context.Provider>;
  }

  function useSlice(): T;
  function useSlice<K extends keyof T>(...keys: K[]): Pick<T, K>;
  function useSlice(...keys: (keyof T)[]) {
    const store = useContext(Context);
    if (!store) {
      throw new Error(missingProvider);
    }
    const [slicer] = useState(createSlicer<T>);
    return useSyncExternalStore(store.subscribe, () => (keys.length === 0 ? store.get() : slicer(store.get(), keys)));
  }

  return { Provider, useSlice };
}
