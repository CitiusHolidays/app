import { useSyncExternalStore } from 'react';

import type { Sending } from './draft';

/**
 * What is on its way, by trip. It lives outside the screens: a traveller may go back to the trip while
 * their photos are still going, and find them where they are on coming back.
 */
const current = new Map<string, Sending>();
const listeners = new Set<() => void>();

export function showSending(tripId: string, sending: Sending | null) {
  if (sending) current.set(tripId, sending);
  else current.delete(tripId);
  for (const listener of listeners) listener();
}

export const sendingNow = (tripId: string) => current.get(tripId) ?? null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSending(tripId: string) {
  return useSyncExternalStore(subscribe, () => sendingNow(tripId));
}
