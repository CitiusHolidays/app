import { type Clock, phoneClock } from './marked-fold';

/** A clock whose timers can be held: one that comes due meanwhile runs a whole wait after it is let go. */
export function createReaderClock(clock: Clock = phoneClock) {
  let on = false;
  const kept = new Set<() => void>();
  return {
    after: (ms: number, run: () => void) => {
      let stop: () => void = () => undefined;
      const start = () => {
        stop = clock.after(ms, () => {
          if (on) kept.add(start);
          else run();
        });
      };
      start();
      return () => {
        stop();
        kept.delete(start);
      };
    },
    /** Holds the timers, or lets them go. */
    hold: (next: boolean) => {
      on = next;
      if (on) return;
      const waiting = [...kept];
      kept.clear();
      for (const start of waiting) start();
    },
    now: clock.now,
  };
}
