import { useSyncExternalStore } from 'react';
import { AppState, type NativeEventSubscription } from 'react-native';

/**
 * One shared clock per resolution, so a screen full of times ticks once, together, on the wall
 * clock's minute (or second), instead of each component running its own interval from whenever it
 * mounted.
 *
 * Imported from `@citius/core/clock`. Read it in the leaf that shows the time, and prefer a
 * selector (`useClock`) that turns the time into what is shown: the component then re-renders only
 * when that changes ("Day 3 of 8" once a day, not 1,440 times).
 */
export type ClockResolution = 'second' | 'minute';

export interface Clock {
  /** The time of the last tick. Read while nothing is subscribed, it is the time now. */
  getSnapshot: () => number;
  /** The first subscriber starts the timer and the foreground listener; the last one stops them. */
  subscribe: (listener: () => void) => () => void;
}

/**
 * A clock that ticks on every multiple of `periodMs` (UTC-aligned, so a minute clock ticks at :00)
 * while anything is subscribed, and again whenever the app comes back to the foreground, since
 * timers do not run in the background.
 */
export function createClock(periodMs: number): Clock {
  let now = Date.now();
  /** A read while idle is reused until the current task ends, so one render sees one time. */
  let idleReadHeld = false;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let foreground: NativeEventSubscription | undefined;

  const period = (time: number) => Math.floor(time / periodMs);

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(tick, periodMs - (Date.now() % periodMs));
  }

  function tick() {
    now = Date.now();
    schedule();
    for (const listener of [...listeners]) listener();
  }

  function stop() {
    clearTimeout(timer);
    timer = undefined;
    foreground?.remove();
    foreground = undefined;
  }

  return {
    getSnapshot() {
      if (listeners.size === 0 && !idleReadHeld) {
        now = Date.now();
        idleReadHeld = true;
        void Promise.resolve().then(() => {
          idleReadHeld = false;
        });
      }
      return now;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        // A boundary passed between the render and this subscription: React sees the new time.
        if (period(Date.now()) !== period(now)) now = Date.now();
        schedule();
        foreground = AppState.addEventListener('change', (state) => {
          if (state === 'active') tick();
        });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
  };
}

const clocks: Record<ClockResolution, Clock> = {
  minute: createClock(60_000),
  second: createClock(1_000),
};

/**
 * What `select` makes of the time, kept current by the shared clock. The component re-renders
 * only when the selected value changes, so `select` must return a primitive (a number, string or
 * boolean) or the same object for the same input.
 */
export function useClock<T>(resolution: ClockResolution, select: (now: number) => T): T {
  const clock = clocks[resolution];
  return useSyncExternalStore(clock.subscribe, () => select(clock.getSnapshot()));
}

const identity = (now: number) => now;

/** The time, re-rendering on every tick. Prefer `useClock` with a selector, or `useToday`. */
export function useNow(resolution: ClockResolution = 'minute'): number {
  return useClock(resolution, identity);
}

/** Local midnight of the day `now` falls on. */
export function startOfLocalDay(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Local midnight today: re-renders once a day, for anything that only depends on the date. */
export function useToday(): number {
  return useClock('minute', startOfLocalDay);
}
