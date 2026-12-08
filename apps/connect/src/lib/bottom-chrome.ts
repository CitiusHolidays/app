import { useEffect, useId, useSyncExternalStore } from 'react';

/**
 * Floating things docked at the bottom of a screen (the tab accessory, the orb pill) say how tall
 * they are here, so a toast rises above them instead of covering them.
 */
const heights = new Map<string, number>();
const listeners = new Set<() => void>();
let total = 0;

function publish() {
  total = [...heights.values()].reduce((sum, height) => sum + height, 0);
  for (const listener of listeners) listener();
}

/** Reserves `height` points at the bottom while `shown`; each caller holds its own reservation. */
export function useDockedHeight(height: number, shown: boolean) {
  const id = useId();
  useEffect(() => {
    if (!shown) return;
    heights.set(id, height);
    publish();
    return () => {
      heights.delete(id);
      publish();
    };
  }, [id, height, shown]);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => total;

/** The points taken by docked bottom chrome right now. */
export function useDockedClearance() {
  return useSyncExternalStore(subscribe, read, read);
}
