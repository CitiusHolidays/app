import { motion } from '@citius/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import { type HeadcountState, newStop } from './headcount';

/** A stop on screen that has not started yet: it can still be taken back. */
export interface WaitingStop {
  /** False once this phone's data was wiped (access withdrawn): then the stop must never be written. */
  current: () => boolean;
  /** The name as typed; empty when the app names it. */
  name: string;
  /** The day as it will be, for the screen only. */
  state: HeadcountState;
}

/**
 * A new stop shows at once but starts only after 5 s, since the office cannot take a stop back. It
 * starts sooner when someone is marked, the screen is left or the app goes to the background. With a
 * screen reader running it waits for one of those: 5 s is too short to find Undo by ear.
 */
export function useNewStop(start: (name: string) => HeadcountState | null) {
  const [waiting, setWaiting] = useState<WaitingStop | null>(null);
  const live = useRef<WaitingStop | null>(null);
  const latestStart = useRef(start);
  useLayoutEffect(() => {
    latestStart.current = start;
  });

  const [actions] = useState(() => {
    const show = (next: WaitingStop | null) => {
      live.current = next;
      setWaiting(next);
    };
    return {
      /** `current` is the store's fence, taken as the stop is asked for. */
      offer: (state: HeadcountState, name: string, current: () => boolean) => show({ current, name, state: newStop(state, name, Date.now()) }),
      /** Starts a waiting stop now, and returns the day with it. Null, and nothing done, when none waits, or when the data it belongs to is gone. */
      settle: (): HeadcountState | null => {
        const stop = live.current;
        if (!stop) return null;
        show(null);
        return stop.current() ? latestStart.current(stop.name) : null;
      },
      takeBack: () => show(null),
    };
  });

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      const settleUnheard = (reading: boolean) => {
        if (!reading && live.current === waiting) actions.settle();
      };
      void AccessibilityInfo.isScreenReaderEnabled().then(settleUnheard, () => settleUnheard(false));
    }, motion.toastShownAction);
    const background = AppState.addEventListener('change', (next) => {
      if (next === 'background') actions.settle();
    });
    return () => {
      clearTimeout(timer);
      background.remove();
    };
  }, [actions, waiting]);
  useEffect(
    () => () => {
      actions.settle();
    },
    [actions]
  );

  return { ...actions, waiting };
}
