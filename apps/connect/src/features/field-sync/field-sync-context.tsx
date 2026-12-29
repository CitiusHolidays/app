import { staffApi } from '@citius/backend';
import { useSerialRun } from '@citius/data';
import { useConvex } from 'convex/react';
import { createContext, type ReactNode, useCallback, useContext } from 'react';

import { canReachServer } from '@/features/gate/reach';
import { useStaffSession } from '@/features/gate/session';
import { useAppStore, useStoredCollection, useStoredValue } from '@/lib/app-store';
import { logEvent } from '@/lib/safe-log';
import { useBackgroundRun } from '@/lib/use-background-run';

import {
  discardRefused,
  drainSyncQueue,
  enqueuePush,
  type FieldPush,
  fieldItemsPrefix,
  fieldOutboxKey,
  queueRowChanges,
  retrySyncNow,
  sendingItem,
  settleItem,
  type StoredSyncItem,
  type SyncDeps,
  type SyncItem,
  storedQueue,
} from './queue';

interface FieldSyncValue {
  /** Stops sending refused items: the record stays on the phone, and a later change queues it again. */
  discard: (keys: string[]) => void;
  /** Queues the latest state of a stop or announcement for the office; sends when it can. */
  enqueue: (push: FieldPush) => void;
  /** The signed-in staff member's queued and synced pushes. */
  items: SyncItem[];
  retry: (keys: string[]) => void;
}

const FieldSyncContext = createContext<FieldSyncValue | null>(null);

/**
 * Sends headcount stops and announcements to the office, like the expense outbox: saved on the
 * phone first, sent when online, retried with backoff, and only by the staff member who made them.
 */
export function FieldSyncProvider({ children }: { children: ReactNode }) {
  const convex = useConvex();
  const { gate, online } = useStaffSession('gate', 'online');
  const { live } = useAppStore();
  const canSend = canReachServer(gate, online);
  const staffId = gate.kind === 'staff' ? gate.staff.staffId : null;
  // One row per queued item. An earlier version kept the whole queue in one array: it is read
  // alongside, and its items move to rows (and the array is removed) with the next change.
  const [legacy, , legacyLoaded] = useStoredValue<StoredSyncItem[] | null>(fieldOutboxKey, null);
  const [rows, rowsLoaded] = useStoredCollection<StoredSyncItem>(fieldItemsPrefix);
  const loaded = legacyLoaded && rowsLoaded;
  const items = storedQueue(legacy, rows.values());
  /** Read straight from the live store: it already holds every change made since the last render. */
  const queued = useCallback(() => {
    const stored = live.collectionSnapshot(fieldItemsPrefix) as ReadonlyMap<string, StoredSyncItem> | undefined;
    return storedQueue(live.snapshot(fieldOutboxKey)?.value as StoredSyncItem[] | null | undefined, stored?.values() ?? []);
  }, [live]);
  /**
   * Applies a change to the whole queue, then writes only the rows it changed. Every change reads
   * through `readSyncItems`, so items saved by an earlier version are converted.
   */
  const update = useCallback(
    async (change: (previous: SyncItem[]) => SyncItem[]) => {
      const stored = live.collectionSnapshot(fieldItemsPrefix) ?? new Map<string, unknown>();
      const legacyItems = live.snapshot(fieldOutboxKey)?.value;
      const { remove, set } = queueRowChanges(stored, change(queued()));
      await Promise.all([
        ...set.map(([key, item]) => live.set(key, item)),
        ...remove.map((key) => live.remove(key)),
        ...(legacyItems ? [live.remove(fieldOutboxKey)] : []),
      ]);
    },
    [live, queued]
  );

  const send = useCallback(async () => {
    if (!canSend || !loaded || !staffId) {
      return;
    }
    // Sign-out or a change of user wipes the store; this run must not write items back after it.
    const current = live.fence();
    const deps: SyncDeps = {
      now: () => Date.now(),
      push: (push) =>
        push.kind === 'headcountStop'
          ? convex.mutation(staffApi.pushHeadcountStop.ref, push.args)
          : convex.mutation(staffApi.recordAnnouncement.ref, push.args),
    };
    const change = (sent: SyncItem, to: (candidate: SyncItem) => SyncItem) =>
      update((previous) => previous.map((candidate) => (candidate.key === sent.key && candidate.staffId === sent.staffId ? to(candidate) : candidate)));
    await drainSyncQueue({
      deps,
      isCurrent: current,
      queued,
      sending: (item) => change(item, (candidate) => sendingItem(candidate, item)),
      settle: async (sent, outcome) => {
        await change(sent, (candidate) => settleItem(candidate, sent, outcome));
        if (outcome.kind === 'retry') logEvent('field-sync.retry-scheduled');
        if (outcome.kind === 'refused') logEvent('field-sync.refused');
      },
      staffId,
    });
  }, [canSend, convex, live, loaded, queued, staffId, update]);
  // One run at a time; a change made during a run gets one more run as soon as it ends.
  const run = useSerialRun(send, (error) => logEvent('field-sync.run-failed', error));

  useBackgroundRun(canSend, run);

  const value: FieldSyncValue = {
    discard: (keys) => {
      if (!staffId) return;
      void update((previous) => discardRefused(previous, keys, staffId));
      logEvent('field-sync.discarded');
    },
    enqueue: (push) => {
      if (!staffId) return;
      void update((previous) => enqueuePush(previous, push, staffId, Date.now()));
      void Promise.resolve().then(run);
    },
    items: items.filter((item) => item.staffId === staffId),
    retry: (keys) => {
      const now = Date.now();
      const retried = new Set(keys);
      void update((previous) =>
        previous.map((item) => (item.staffId === staffId && retried.has(item.key) ? retrySyncNow(item, now) : item))
      );
      void Promise.resolve().then(run);
    },
  };
  return <FieldSyncContext.Provider value={value}>{children}</FieldSyncContext.Provider>;
}

export function useFieldSync() {
  const value = useContext(FieldSyncContext);
  if (!value) {
    throw new Error('useFieldSync needs FieldSyncProvider');
  }
  return value;
}
