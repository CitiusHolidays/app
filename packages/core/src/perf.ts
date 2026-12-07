import { useEffect } from 'react';

/**
 * Journey marks for local performance baselines. Each mark prints one line to the device log
 * (`[citius-perf] {...}`), once per app process, so a cold launch yields one line per mark.
 *
 * Imported from `@citius/core/perf` so screens don't pull in the auth clients.
 *
 * Off unless the bundle is built with `EXPO_PUBLIC_PERF_LOG=1`. `performance.now()` counts from
 * system boot in React Native, so each line carries the native start time as well: the launch
 * cost of a mark is `now - nativeStart`.
 */
// Written out literally so Expo inlines it at build time.
declare const process: { env: Record<string, string | undefined> };
const enabled = process.env.EXPO_PUBLIC_PERF_LOG === '1';
const marked = new Set<string>();

type StartupTiming = {
  endTime?: number;
  executeJavaScriptBundleEntryPointStart?: number;
  startTime?: number;
};

export function perfMark(app: 'connect' | 'customer', name: string): void {
  if (!enabled || marked.has(name)) return;
  marked.add(name);
  const startup = (performance as unknown as { rnStartupTiming?: StartupTiming }).rnStartupTiming;
  const line = {
    app,
    jsStart: startup?.executeJavaScriptBundleEntryPointStart,
    name,
    nativeStart: startup?.startTime,
    now: performance.now(),
    wall: Date.now(),
  };
  console.log(`[citius-perf] ${JSON.stringify(line)}`);
}

/** Marks `name` the first time `ready` is true. */
export function usePerfMark(app: 'connect' | 'customer', name: string, ready: boolean): void {
  useEffect(() => {
    if (ready) perfMark(app, name);
  }, [app, name, ready]);
}
