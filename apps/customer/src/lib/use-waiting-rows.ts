import { useLiveCollection, useSerialRun } from '@citius/data';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useCustomerSession } from '@/features/session/session';

import { useAppStore } from './app-store';
import { onConnected } from './connection';
import { logEvent } from './safe-log';
import type { WaitingDeps } from './waiting-rows';

/** How often rows whose delay is over are looked for. */
const RETRY_MS = 30_000;

/**
 * Sends the rows saved under a prefix: a new one at once, all of them the moment the connection is back (as the phone or
 * as the app's own connection tells it), and otherwise those whose delay is over, looked at every 30 s and on coming
 * back to the app.
 *
 * @param send keeps one identity between renders
 */
export function useWaitingRows<Row>(
  prefix: string,
  isWaiting: (row: Row) => boolean,
  send: (keys: readonly string[], deps: WaitingDeps<Row>) => Promise<void>,
  failed: string
) {
  const { live: reachable } = useCustomerSession();
  const { live: store } = useAppStore();
  const [rows, loaded] = useLiveCollection<Row>(store, prefix);
  const waiting = [...rows.values()].some(isWaiting);
  /** As it is when a run starts: one asked for before the traveller signed out must not start after it. */
  const canReach = useRef(false);
  /** The connection came back and no run has started since. */
  const reconnected = useRef(false);
  const once = useCallback(async () => {
    if (!canReach.current || !loaded) return;
    const hurry = reconnected.current;
    reconnected.current = false;
    await send([...(store.collectionSnapshot(prefix)?.keys() ?? [])], {
      current: (key) => (store.snapshot(key)?.value ?? null) as Row | null,
      hurry,
      // Signing out wipes the store; nothing is written back after it.
      isCurrent: store.fence(),
      log: logEvent,
      now: () => Date.now(),
      remove: (key) => store.remove(key),
      save: (key, row) => store.set(key, row),
    });
  }, [loaded, prefix, send, store]);
  const run = useSerialRun(once, (error) => logEvent(failed, error));
  // Before the run below, which this change of connection also starts.
  useEffect(() => {
    canReach.current = reachable;
    if (reachable) reconnected.current = true;
  }, [reachable]);
  useEffect(
    () =>
      onConnected(() => {
        reconnected.current = true;
        void run();
      }),
    [run]
  );
  useEffect(() => {
    if (reachable && waiting) void run();
  }, [reachable, rows, run, waiting]);
  useEffect(() => {
    if (!reachable || !waiting) return;
    const timer = setInterval(() => void run(), RETRY_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [reachable, run, waiting]);
}
