import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

/**
 * What the page in front has under the phone's clock. A window of the phone's own that opens over the page (`Modal`) keeps
 * the clock's colour as the page had it, and cannot ask for another: it has to put the ground under it that suits it.
 */
export type Under = 'paper' | 'photo';

/** What the page in front last said. */
let front: { under: Under } | null = null;

export const underClock = (): Under => front?.under ?? 'paper';

/**
 * Said by a page with a photo under the clock, while it is in front; every other page has paper there. A page that opens
 * over it can say its own before this one is told that it has gone back, so each takes away only what it said itself.
 */
export function useUnderClock(now: Under) {
  useFocusEffect(
    useCallback(() => {
      const mine = { under: now };
      front = mine;
      return () => {
        if (front === mine) front = null;
      };
    }, [now]),
  );
}
