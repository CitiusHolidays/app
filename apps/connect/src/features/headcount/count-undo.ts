import { type HeadcountMark, type HeadcountState, localDay } from './headcount';

/**
 * The one mark that can be undone: who, at which stop, on which day, and what the tap said. The
 * screen holds at most one, and the next mark replaces it.
 */
export interface CountUndo {
  day: string;
  here: boolean;
  jobCardId: string;
  stopId: string;
  travellerId: string;
}

/** What to remember about a mark just written to `state`'s day. */
export function undoFor(state: Pick<HeadcountState, 'day' | 'jobCardId'>, mark: Omit<HeadcountMark, 'at'>): CountUndo {
  return { day: state.day, here: mark.here, jobCardId: state.jobCardId, stopId: mark.stopId, travellerId: mark.travellerId };
}

/**
 * Whether Undo can still be offered: the same trip and day, that stop still the current one, and
 * the traveller still as the tap left them.
 */
export function canUndo(undo: CountUndo | null, state: HeadcountState, now: number): undo is CountUndo {
  const stop = state.stops.at(-1);
  return (
    undo !== null &&
    stop?.id === undo.stopId &&
    state.jobCardId === undo.jobCardId &&
    state.day === undo.day &&
    localDay(now) === undo.day &&
    stop.present.includes(undo.travellerId) === undo.here
  );
}

/**
 * The mark that takes a tap back, or null when it can no longer be. It writes the opposite of what
 * was tapped, never the opposite of what the record says now, so it cannot mark anyone by accident.
 * Read `state` from the store at the press, not from the last render.
 *
 * Its time is always later than the stop's last change, even when the phone's clock was set back:
 * the queue and the office both keep the latest.
 */
export function undoMark(undo: CountUndo | null, state: HeadcountState, now: number): HeadcountMark | null {
  if (!canUndo(undo, state, now)) return null;
  const stop = state.stops.at(-1);
  const changed = stop?.updatedAt ?? stop?.startedAt ?? 0;
  return { at: Math.max(now, changed + 1), here: !undo.here, stopId: undo.stopId, travellerId: undo.travellerId };
}
