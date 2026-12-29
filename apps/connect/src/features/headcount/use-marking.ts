import { haptic } from '@citius/ui';
import { useState } from 'react';

import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';

import { coachGroups } from './coach-groups';
import { canUndo, type CountUndo, undoFor, undoMark } from './count-undo';
import type { HeadcountState } from './headcount';
import { type FoldList, type HeldRows, useMarkedFold } from './marked-fold';
import type { useHeadcount } from './use-headcount';

const NOBODY: ReadonlySet<string> = new Set();
const NONE: HeldRows = new Map();

const presentAt = (state: HeadcountState): ReadonlySet<string> => new Set(state.stops.at(-1)?.present);

/** Whether a mark filled a coach: someone was still to mark in it, and now nobody is. */
function filledCoach(pack: TripPack, before: ReadonlySet<string>, after: ReadonlySet<string>) {
  const was = coachGroups(pack, before);
  return coachGroups(pack, after).some((group, index) => group.left === 0 && (was[index]?.left ?? 0) > 0);
}

/**
 * A tap on a name: the mark, the rows that wait to leave, the buzz, and the one Undo. `onRows` is
 * told how the rows will be just before they leave, or come back, so the list can keep its place.
 */
export function useMarking({
  beforeMark,
  headcount: { toggle, write },
  list,
  now,
  onRows,
  pack,
  present,
  send,
  state,
}: {
  /** Runs before a mark is written: a new stop that waits starts first, so the mark lands on it. */
  beforeMark: () => void;
  headcount: Pick<ReturnType<typeof useHeadcount>, 'toggle' | 'write'>;
  list: FoldList;
  now: number;
  onRows: (next: { held: HeldRows; present: ReadonlySet<string> }, leaving: ReadonlySet<string>) => void;
  pack: TripPack;
  present: ReadonlySet<string>;
  send: (next: HeadcountState) => void;
  state: HeadcountState;
}) {
  const fold = useMarkedFold({ beforeFold: (leaving) => onRows({ held: NONE, present }, leaving), list });
  const [last, setLast] = useState<{ name: string; undo: CountUndo } | null>(null);

  const mark = (entry: RosterEntry) => {
    // While rows are leaving, the finger was aimed at one that has moved: nobody is marked.
    if (!fold.tap(entry.id, present.has(entry.id))) return;
    beforeMark();
    const next = toggle(entry.id);
    const stop = next?.stops.at(-1);
    if (!next || !stop) return;
    const after = presentAt(next);
    // One buzz a tap: a tick, and on the mark that fills a coach its success instead.
    haptic(filledCoach(pack, present, after) ? 'success' : 'tick');
    setLast({ name: entry.name, undo: undoFor(next, { here: after.has(entry.id), stopId: stop.id, travellerId: entry.id }) });
    send(next);
  };

  const takeBack = () => {
    if (!last) return;
    const { undo } = last;
    setLast(null);
    const next = write((current) => undoMark(undo, current, Date.now()));
    if (!next) return;
    haptic('light');
    // Written even while rows are leaving; only then is the row not held where it was.
    const kept = fold.tap(undo.travellerId, undo.here);
    const held = kept && !fold.held.has(undo.travellerId) ? new Map(fold.held).set(undo.travellerId, undo.here) : fold.held;
    onRows({ held, present: presentAt(next) }, NOBODY);
    send(next);
  };

  return {
    clearRows: fold.clear,
    dropUndo: () => setLast(null),
    held: fold.held,
    mark,
    scrolled: fold.scrolled,
    takeBack,
    /** Who Undo is about, while it can still be offered. */
    undo: last && canUndo(last.undo, state, now) ? { here: last.undo.here, name: last.name } : null,
  };
}
