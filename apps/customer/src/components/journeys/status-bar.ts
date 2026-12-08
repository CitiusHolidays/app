import { useSyncExternalStore } from 'react';

/**
 * Whether a photo is under the status bar on Journeys (the cover layout, scrolled to the top), so
 * the tabs' screen turns its status bar light. Journeys writes it as the scroll crosses the
 * cover's edge (once per crossing); the tabs layout reads it.
 */
let photoUnder = false;
const listeners = new Set<() => void>();

export function setPhotoUnderStatusBar(next: boolean) {
  if (next === photoUnder) return;
  photoUnder = next;
  for (const listener of listeners) listener();
}

export function usePhotoUnderStatusBar() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => photoUnder,
    () => photoUnder
  );
}
