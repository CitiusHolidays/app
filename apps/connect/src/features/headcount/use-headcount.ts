import { useToday } from '@citius/core/clock';

import { useAppStore, useStoredCollection, useStoredValue } from '@/lib/app-store';

import {
  type HeadcountMark,
  type HeadcountState,
  headcountKey,
  headcountMarkKey,
  headcountMarksPrefix,
  localDay,
  newStop,
  startHeadcount,
  toggleMark,
  withMarks,
} from './headcount';

/** The first stop of a day nothing is saved for: the same at every render, and never written. */
const UNSAVED = 'stop-unsaved';

/**
 * Today's headcount for one trip, kept on this phone and shared by every screen. "Today" follows
 * the clock: past midnight the next tap starts a new day's record, even if the screen stayed open.
 *
 * The day's record holds the stops; who is here is one row per traveller and stop (a mark), so a
 * tap writes that traveller's row alone, not the whole day.
 */
export function useHeadcount(jobCardId: string | null) {
  const { live } = useAppStore();
  // Re-renders at midnight, not every minute: nothing else here depends on the time of day.
  const today = useToday();
  const day = localDay(today);
  const key = jobCardId ? headcountKey(jobCardId, day) : null;
  const prefix = jobCardId ? headcountMarksPrefix(jobCardId, day) : null;
  const [stored, setStored, recordLoaded] = useStoredValue<HeadcountState | null>(key, null);
  const [marks, marksLoaded] = useStoredCollection<HeadcountMark>(prefix);
  const loaded = recordLoaded && marksLoaded;
  // Until today's record is read, `state` is a fresh start for display only.
  const base = stored ?? (jobCardId ? startHeadcount(jobCardId, today, UNSAVED) : null);
  const state = base ? withMarks(base, marks.values()) : null;

  /**
   * The record and marks as the store holds them this instant, so two taps between renders each
   * see the other. Before today's record is read nothing is saved: a fresh start would overwrite it.
   * Today's first change starts the day's record at the time of that change.
   */
  const latest = () => {
    if (!loaded || !key || !prefix || !jobCardId) return null;
    const record = (live.snapshot(key)?.value as HeadcountState | null | undefined) ?? null;
    const rows = live.collectionSnapshot(prefix) as ReadonlyMap<string, HeadcountMark> | undefined;
    return { record, state: withMarks(record ?? startHeadcount(jobCardId, Date.now()), rows?.values() ?? []) };
  };

  /**
   * Writes one traveller's mark, worked out from the record this instant, and returns the new state,
   * so the caller can send the changed stop to the office. Null when there is nothing to write. The
   * day's record is saved too the first time only, so the stop the mark belongs to survives a restart.
   */
  const write = (make: (state: HeadcountState) => HeadcountMark | null) => {
    const current = latest();
    const mark = current && make(current.state);
    if (!current || !mark || !jobCardId) return null;
    if (!current.record) void setStored(current.state);
    void live.set(headcountMarkKey(jobCardId, current.state.day, mark), mark);
    return withMarks(current.state, [mark]);
  };

  return {
    loaded,
    /** Every mark of today, to count those the office does not have yet. */
    marks,
    /** Saves the new stop in the day's record and returns the new state, to send to the office. */
    newStop: (label: string) => {
      const current = latest();
      if (!current) return null;
      const next = newStop(current.state, label, Date.now());
      void setStored(next);
      return next;
    },
    state,
    /** Marks this traveller at the current stop, or takes the mark back: the opposite of what the record says. */
    toggle: (travellerId: string) => write((current) => toggleMark(current, travellerId, Date.now())),
    write,
  };
}
