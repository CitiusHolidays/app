import type { TripSummary } from '@citius/backend/customer';
import { type ComponentRef, useEffect, useRef } from 'react';
import { PixelRatio, type View } from 'react-native';

import { coverWidth, photoWidth, type Size } from '@/features/trips/cover';

import { DRAWN_WAIT_MS, primeStore, type Rect } from './flight';

export interface CardOpen {
  /** When it was tapped, in ms, if it has waited since. */
  at?: number;
  /** Where the trip grows from, in window points, and the pixel width of its photo's file. */
  pixelWidth: number;
  rect: Rect | null;
  trip: TripSummary;
}


interface Waiting {
  /** When it was tapped, in ms. */
  at: number;
  timer: ReturnType<typeof setTimeout>;
}

/** The tap waiting for its window's pictures: one for the whole screen, so two windows never both open. */
let waiting: Waiting | null = null;

/** Forgets the tap a window kept, if it kept one. */
function letGo(kept: { current: Waiting | null }) {
  if (!kept.current) return;
  clearTimeout(kept.current.timer);
  if (waiting === kept.current) waiting = null;
  kept.current = null;
}

/** Whether a trip is already on its way to opening, so another tap is left alone. */
export const tapWaits = () => waiting !== null;

/**
 * What a window needs to open its trip: a frame inside the glass to measure, and the pixel width of
 * its photo's file (the flight reuses that file, mounted on press-in by `prime`).
 * A tap before the window's pictures are on screen is kept, and opens the trip as they arrive;
 * while one is kept, no other tap counts.
 */
export function useCardOpen(trip: TripSummary, view: Size, onOpen: (open: CardOpen) => void) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const ready = useRef(false);
  const kept = useRef<Waiting | null>(null);
  const ratio = PixelRatio.get();
  const pixelWidth = trip.cover ? coverWidth(trip.cover, view, ratio) : photoWidth(Math.ceil(view.width * ratio));
  useEffect(() => () => letGo(kept), []);
  const go = (at?: number) => {
    const from = frame.current;
    if (!from) return onOpen({ at, pixelWidth, rect: null, trip });
    from.measureInWindow((x, y, width, height) => onOpen({ at, pixelWidth, rect: { height, width, x, y }, trip }));
  };
  const open = () => {
    if (waiting) return;
    if (ready.current) return go();
    const at = Date.now();
    waiting = {
      at,
      // The one wait there is: what is left of it goes to the layer's pictures.
      timer: setTimeout(() => {
        letGo(kept);
        ready.current = true;
        go(at);
      }, DRAWN_WAIT_MS),
    };
    kept.current = waiting;
  };
  const onReady = () => {
    ready.current = true;
    if (!kept.current) return;
    const { at } = kept.current;
    letGo(kept);
    go(at);
  };
  const prime = () => primeStore.set({ cardPixelWidth: pixelWidth, photo: trip.cover, tripId: trip.tripId });
  return { frame, onReady, open, pixelWidth, prime };
}
