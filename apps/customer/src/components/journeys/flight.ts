import type { DestinationPhoto } from '@citius/backend/customer';
import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

/**
 * A Journeys card growing into its trip and shrinking back into its slot (board picks 29 and 33).
 * The installed Reanimated (4.7) keeps shared-element transitions behind an experimental native
 * flag, and a transparent native modal would take the plan and updates screens' headers away on
 * iOS (Android presents the trip as one, only so Journeys stays drawn under the drag-back; see
 * `app-shell.tsx`), so the card's photo flies on the Journeys screen itself instead: a copy of it grows from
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

/**
 * The flying photo's motion, shared so the trip's drag-back can put the photo exactly where it let
 * go of the page in the same UI frame that hides the page (no frame without the photo). `from` is
 * the card's slot, `to` the other end, `progress` 0 at the card and 1 at `to`, `shown` its opacity.
 */
export const flightMotion = {
  from: makeMutable<Rect>({ height: 0, width: 0, x: 0, y: 0 }),
  progress: makeMutable(0),
  shown: makeMutable(0),
  to: makeMutable<Rect>({ height: 0, width: 0, x: 0, y: 0 }),
};

/** Drawn at `rect` in place of the page being let go (UI thread). */
export function showFlightAt(rect: Rect) {
  'worklet';
  flightMotion.to.set(rect);
  flightMotion.progress.set(1);
  flightMotion.shown.set(1);
}

/** Hidden under a page being dragged, so Journeys shows the card's empty slot, not a second photo. */
export function hideFlight() {
  'worklet';
  flightMotion.shown.set(0);
}

/**
 * The card under the finger, before it is let go: Journeys mounts its photo (the same file, at the
 * card's pixel width) unseen on press-in, so the flight draws the picture from its first frame.
 */
export interface FlightPrime {
  cardPixelWidth: number;
  photo: DestinationPhoto | null;
  tripId: string;
}

let primed: FlightPrime | null = null;
const primeListeners = new Set<() => void>();

export const primeStore = {
  get: () => primed,
  set(next: FlightPrime) {
    if (primed && primed.tripId === next.tripId && primed.cardPixelWidth === next.cardPixelWidth && primed.photo?.path === next.photo?.path) return;
    primed = next;
    for (const listener of primeListeners) listener();
  },
  subscribe(listener: () => void) {
    primeListeners.add(listener);
    return () => {
      primeListeners.delete(listener);
    };
  },
};

export function useFlightPrime() {
  return useSyncExternalStore(primeStore.subscribe, primeStore.get, primeStore.get);
}

/** Where the trip was let go, for the trip screen to report as it closes. */
export function releaseFlight(tripId: string, rect: Rect, velocityY: number) {
  const flight = flightStore.get();
  if (!flight || flight.tripId !== tripId) return;
  flightStore.set({ ...flight, phase: 'back', release: { rect, velocityY } });
}
