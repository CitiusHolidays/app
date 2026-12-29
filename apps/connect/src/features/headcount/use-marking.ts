import { haptic, motion } from '@citius/ui';
import { useEffect, useLayoutEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';

import { coachGroups, tripSum } from './coach-groups';
import { canUndo, type CountUndo, undoFor, undoMark } from './count-undo';
import { filledWords, REFUSED_WORDS } from './count-words';
import type { HeadcountState } from './headcount';
import { type Aim, type FoldList, type HeldRows, useMarkedFold } from './marked-fold';
import { createReaderClock } from './reader-clock';
import type { useHeadcount } from './use-headcount';

const NOBODY: ReadonlySet<string> = new Set();

const presentAt = (state: HeadcountState): ReadonlySet<string> => new Set(state.stops.at(-1)?.present);

/** The coach that a mark filled: someone was still to mark in it, and now nobody is. */
function filledCoach(pack: TripPack, before: ReadonlySet<string>, after: ReadonlySet<string>) {
  const was = coachGroups(pack, before);
  return coachGroups(pack, after).find((group, index) => group.left === 0 && (was[index]?.left ?? 0) > 0);
}

/** The coach a mark filled, and the trip's count then. */
interface Filled {
  coach: string;
  here: number;
  total: number;
}

/** "Everyone on K02 is here", while that is so and the count is still the one the mark made. */
function filledNow(filled: Filled | null, pack: TripPack, present: ReadonlySet<string>) {
  if (!filled) return null;
  const groups = coachGroups(pack, present);
  const trip = tripSum(groups);
  const group = groups.find(({ value }) => value === filled.coach);
  return group?.left === 0 && trip.here === filled.here && trip.total === filled.total ? filledWords(group, groups, pack.complete) : null;
}

/**
 * A tap on a name: the mark, the rows that wait to leave, the buzz, and the one Undo. `onRows` is
 * told how the rows will be just before they leave, or come back, so the list can keep its place; it
 * answers which of them move on the screen.
 *
 * While a screen reader is on (`reading`), marked rows do not leave by themselves: the reader would lose
 * its place with them. They go when another list is opened, or a wait after the reader is turned off.
 */
export function useMarking({
  beforeMark,
  headcount: { toggle, write },
  leftOf,
  list,
  now,
  onRows,
  pack,
  present,
  reading = false,
  send,
  state,
}: {
  /** Runs before a mark is written: a new stop that waits starts first, so the mark lands on it. */
  beforeMark: () => void;
  headcount: Pick<ReturnType<typeof useHeadcount>, 'toggle' | 'write'>;
  /** How many would be left to mark in the open coach. */
  leftOf: (present: ReadonlySet<string>) => number;
  list: FoldList;
  now: number;
  onRows: (next: { held: HeldRows; present: ReadonlySet<string> }, leaving: ReadonlySet<string>, keep: string | undefined, settled: () => void) => ReadonlySet<string>;
  pack: TripPack;
  present: ReadonlySet<string>;
  reading?: boolean;
  send: (next: HeadcountState) => void;
  state: HeadcountState;
}) {
  const [last, setLast] = useState<{ filled: Filled | null; name: string; said: boolean; undo: CountUndo } | null>(null);
  /** Refused taps in a row, while the bar says so: each is felt, spoken and shown for its full time. */
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals === 0) return;
    const timer = setTimeout(() => setRefusals(0), motion.toastShown);
    return () => clearTimeout(timer);
  }, [refusals]);
  const refuse = () => {
    haptic('warning');
    AccessibilityInfo.announceForAccessibility(`${REFUSED_WORDS.title}. ${REFUSED_WORDS.text}`);
    setRefusals((count) => count + 1);
    setLast((was) => was && { ...was, said: true });
  };
  const [clock] = useState(() => createReaderClock());
  useLayoutEffect(() => clock.hold(reading), [clock, reading]);
  const fold = useMarkedFold({ beforeFold: (leaving, held, keep, settled) => onRows({ held, present }, leaving, keep, settled), clock, list, onRefused: refuse });
  const mark = (pressed: RosterEntry, own: Aim | null) => {
    // The person the finger came down on, whoever the row is drawn for by now.
    const aim = fold.aim(pressed.id, own);
    const entry = aim.id === pressed.id ? pressed : pack.roster.find(({ id }) => id === aim.id);
    if (aim.refused) return;
    if (!entry) {
      refuse();
      return;
    }
    setRefusals(0);
    beforeMark();
    const next = toggle(entry.id);
    const stop = next?.stops.at(-1);
    if (!next || !stop) return;
    const after = presentAt(next);
    fold.tap(entry.id, present.has(entry.id), { finger: !reading, last: list === 'left' && leftOf(after) === 0 });
    // One buzz a tap: a tick, and on the mark that fills a coach its success instead.
    const filled = filledCoach(pack, present, after);
    haptic(filled ? 'success' : 'tick');
    const { here, total } = tripSum(coachGroups(pack, after));
    setLast({ filled: filled ? { coach: filled.value, here, total } : null, name: entry.name, said: false, undo: undoFor(next, { here: after.has(entry.id), stopId: stop.id, travellerId: entry.id }) });
    send(next);
  };

  const takeBack = () => {
    if (!last) return;
    const { undo } = last;
    setLast(null);
    setRefusals(0);
    const next = write((current) => undoMark(undo, current, Date.now()));
    if (!next) return;
    haptic('light');
    fold.tap(undo.travellerId, undo.here);
    const held = fold.held.has(undo.travellerId) ? fold.held : new Map(fold.held).set(undo.travellerId, undo.here);
    fold.moved(onRows({ held, present: presentAt(next) }, NOBODY, undefined, fold.settled));
    send(next);
  };

  const refused = refusals > 0;
  const undoable = last !== null && canUndo(last.undo, state, now);
  const filled = reading && undoable ? filledNow(last.filled, pack, present) : null;
  return {
    clearRows: () => {
      setRefusals(0);
      fold.clear();
    },
    down: fold.down,
    dragged: fold.dragged,
    dropUndo: () => setLast(null),
    /** What the last mark finished, for a screen reader: "Everyone on K02 is here". */
    filled,
    /** The same for the bar, which speaks as its words change: not again after a refusal had taken their place. */
    first: last?.said ? null : filled,
    held: fold.held,
    mark,
    /** Whether a press on a row of words or a link is for it. Refused, aloud, when it had only just come there. */
    meant: (key: string, own: Aim | null) => !fold.aim(key, own).refused,
    refused,
    scrolled: fold.scrolled,
    takeBack,
    touch: fold.touch,
    /** Who Undo is about, while it can still be offered. Not after a refused tap: that changed nothing. */
    undo: !refused && undoable ? { here: last.undo.here, id: last.undo.travellerId, name: last.name } : null,
  };
}
