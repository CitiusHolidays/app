import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

/**
 * What the page in front has under the phone's clock. A window of the phone's own that opens over the page (`Modal`) keeps
 * the clock's colour as the page had it, and cannot ask for another: it has to put the ground under it that suits it.
 */
export type Under = 'paper' | 'photo';

let under: Under = 'paper';

export const underClock = () => under;

/** Said by a page with a photo under the clock, while it is in front; every other page has paper there. */
export function useUnderClock(now: Under) {
  useFocusEffect(
    useCallback(() => {
      under = now;
      return () => {
        under = 'paper';
      };
    }, [now]),
  );
}
