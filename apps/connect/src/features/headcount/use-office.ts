import { useState } from 'react';

import { useFieldSync } from '@/features/field-sync/field-sync-context';
import { headcountStopPush } from '@/features/field-sync/pushes';
import { enqueuePush, type SyncItem, syncKey, syncSummary } from '@/features/field-sync/queue';
import { useFieldStatus } from '@/features/field-sync/status-layer';
import { useFake } from '@/features/specimens/fakes';
import type { TripPack } from '@/features/trip-pack/trip-pack';
import { useTrips } from '@/features/trips/trips-context';
import { useUndoable } from '@/lib/undo';

import { syncWords } from './count-words';
import type { HeadcountMark, HeadcountState } from './headcount';
import { earlierRefusedTitle, officeLine, officeNotes, refusedLines } from './office-line';

/** A refused stop, faked from the specimen screen; its buttons do nothing. */
function useFakeRefused(state: HeadcountState): SyncItem[] {
  const fake = useFake('refusedStop');
  const stop = state.stops.at(-1);
  if (fake === 'real' || !stop) return [];
  const push = headcountStopPush(state, stop);
  return [{ ...push, key: `specimen:${syncKey(push)}`, problem: 'This trip is no longer assigned to you.', staffId: 'specimen', status: 'needsAttention', updatedAt: stop.updatedAt ?? stop.startedAt }];
}

/** Queues the stop that just changed (always the current one) for the office. */
export function useSendStop() {
  const { enqueue } = useFieldSync();
  return (next: HeadcountState) => {
    const changed = next.stops.at(-1);
    if (changed) enqueue(headcountStopPush(next, changed));
  };
}

/** Whether there is a connection, and whether a refresh would do anything. */
export function useReach() {
  const { status } = useFieldStatus();
  const { canRefresh } = useTrips('canRefresh');
  const online = status.connection !== 'offline';
  return { canRefresh: online && canRefresh, online };
}

/**
 * Today's stops on their way to the office: the line that says where they stand, what can be done
 * about it, and the way to send a change. `waiting` is a new stop that has not started yet.
 */
export function useOffice({ marks, now, online, pack, state, undoShown, waiting }: { marks: Iterable<HeadcountMark>; now: number; online: boolean; pack: TripPack; state: HeadcountState; undoShown: boolean; waiting: boolean }) {
  const sync = useFieldSync();
  const { refreshPack } = useTrips('refreshPack');
  const [refreshing, setRefreshing] = useState(false);
  const stopping = useUndoable<string>();
  const faked = useFakeRefused(state);

  const todays = new Set(state.stops.map((stop) => syncKey(headcountStopPush(state, stop))));
  const refusedKey = (items: readonly SyncItem[]) => items.map((item) => item.key).join('|');
  const given = (items: SyncItem[]) => {
    const refused = items.filter((item) => item.status === 'needsAttention');
    // Stopped, behind its Undo: gone from here already.
    return stopping.pending.has(refusedKey(refused)) ? items.filter((item) => item.status !== 'needsAttention') : items;
  };
  const queued = given([...sync.items.filter((item) => todays.has(item.key)), ...faked]);
  const stop = state.stops.at(-1);
  // A stop that has not started is not at the office either, so the line says that it waits.
  const items = waiting && stop ? enqueuePush(queued, headcountStopPush(state, stop), '', now) : queued;
  // A stop the office refused on an earlier day is not on this screen any more, but still waits
  // for the tour manager (the Today pill counts it), so it is offered here too.
  const earlier = given(
    sync.items.filter((item) => item.kind === 'headcountStop' && item.args.jobCardId === pack.jobCardId && item.status === 'needsAttention' && !todays.has(item.key))
  );
  const notes = officeNotes(items);
  const line = officeLine({ earlier: earlier.length > 0, notes: notes.length > 0, words: syncWords({ complete: pack.complete, items, marks, now, online, undoShown }) });

  /** What a sheet about refused stops shows and does. */
  const refusedOf = (refused: SyncItem[], lines: readonly string[]) => {
    const summary = syncSummary(refused);
    if (summary.kind !== 'problem') return null;
    const { keys, problem } = summary;
    return {
      lines,
      onDiscard: () =>
        stopping.offer(keys.join('|'), {
          commit: () => sync.discard(keys),
          detail: 'It stays on this phone. If you change it later, the app tries again.',
          text: 'Stopped sending',
        }),
      onRetry: () => sync.retry(keys),
      problem,
    };
  };

  return {
    earlier: earlier.length > 0 ? { ...refusedOf(earlier, [])!, title: earlierRefusedTitle(earlier) } : null,
    line,
    notes,
    refresh: () => {
      setRefreshing(true);
      void refreshPack().finally(() => setRefreshing(false));
    },
    refreshing,
    refused: refusedOf(items, refusedLines(items, state, pack.roster, pack.complete)),
    /** A mark is a change: what was being given up is given up now, and the change is sent. */
    settle: () => {
      for (const key of stopping.pending) stopping.settle(key);
    },
  };
}
