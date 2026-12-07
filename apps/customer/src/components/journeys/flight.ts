import type { DestinationPhoto } from '@citius/backend/customer';
import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

/**
 * A Journeys card growing into its trip and shrinking back into its slot (board picks 29 and 33).
 * The installed Reanimated (4.7) keeps shared-element transitions behind an experimental native
 * flag, and a transparent native modal would take the plan and updates screens' headers away on
 * iOS, so the card's photo flies on the Journeys screen itself instead: a copy of it grows from
 * the card to the hero, the trip screen fades in over the copy, and on the way back the copy
 * shrinks from wherever the trip was let go into the card's slot. Transform and opacity only, on
 * the UI thread. The store below is what the two screens share.
 */
export interface Rect {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface Flight {
  /** Where the card sits on Journeys, in window points. */
  card: Rect;
  /** The pixel width of the card's photo file, already on the phone. */
  cardPixelWidth: number;
  /** out: growing to the trip. open: the trip is up. back: shrinking home from `from`. */
  phase: 'out' | 'open' | 'back';
  photo: DestinationPhoto | null;
  /** The photo's rect when the trip was let go, and the finger's speed (points/s). */
  release?: { rect: Rect; velocityY: number };
  tripId: string;
}

let current: Flight | null = null;
const listeners = new Set<() => void>();

export const flightStore = {
  get: () => current,
  set(next: Flight | null) {
    current = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useFlight() {
  return useSyncExternalStore(flightStore.subscribe, flightStore.get, flightStore.get);
}

/** The trip whose card is in flight: its card hides, so the photo is never drawn twice. */
export const hiddenTrip = makeMutable('');

/** Where the trip was let go, for the trip screen to report as it closes. */
export function releaseFlight(tripId: string, rect: Rect, velocityY: number) {
  const flight = flightStore.get();
  if (!flight || flight.tripId !== tripId) return;
  flightStore.set({ ...flight, phase: 'back', release: { rect, velocityY } });
}
