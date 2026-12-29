import { changedAt } from '@/features/field-sync/pushes';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';
import { localId } from '@/lib/ids';

export interface HeadcountStop {
  /**
   * Marks and the office go by it, so no two stops may ever share one. It is random: two stops can
   * start in the same millisecond, and a clock set back gives the same time twice. Stops saved by
   * earlier versions keep the time they were named by.
   */
  id: string;
  label: string;
  present: string[];
  startedAt: number;
  /** When this stop last changed on the phone; the office keeps the latest. Older stops lack it. */
  updatedAt?: number;
}

/** One trip, one local day. The phone keeps the record; each stop is also sent to the office. */
export interface HeadcountState {
  day: string;
  jobCardId: string;
  stops: HeadcountStop[];
}

export interface HeadcountSummary {
  expected: number;
  missing: RosterEntry[];
  present: number;
  stopLabel: string;
}

export function localDay(now: number) {
  const date = new Date(now);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export const headcountKey = (jobCardId: string, day: string) => `headcount:${jobCardId}:${day}`;

/**
 * One traveller's latest mark at one stop. Each is its own row in the store, so a tap writes that
 * row alone instead of the whole day's record. `here: false` is kept (not deleted), so the stop's
 * version (its latest change) only ever moves forward.
 */
export interface HeadcountMark {
  at: number;
  here: boolean;
  stopId: string;
  travellerId: string;
}

/** Every mark of one trip's day sits under this prefix. */
export const headcountMarksPrefix = (jobCardId: string, day: string) => `headcount-mark:${jobCardId}:${day}:`;

export const headcountMarkKey = (jobCardId: string, day: string, mark: Pick<HeadcountMark, 'stopId' | 'travellerId'>) =>
  `${headcountMarksPrefix(jobCardId, day)}${mark.stopId}:${mark.travellerId}`;

const byTime = (left: HeadcountMark, right: HeadcountMark) =>
  left.at - right.at || (left.travellerId < right.travellerId ? -1 : left.travellerId > right.travellerId ? 1 : 0);

/**
 * The day's record with the marks applied: a mark puts its traveller in or out of that stop, in
 * the order they were tapped, and moves the stop's `updatedAt` to its time. Unchanged stops (and
 * the record itself, when no mark applies) keep their identity.
 */
export function withMarks(state: HeadcountState, marks: Iterable<HeadcountMark>): HeadcountState {
  const byStop = new Map<string, HeadcountMark[]>();
  for (const mark of marks) {
    const list = byStop.get(mark.stopId);
    if (list) list.push(mark);
    else byStop.set(mark.stopId, [mark]);
  }
  if (byStop.size === 0) return state;
  let changed = false;
  const stops = state.stops.map((stop) => {
    const mine = byStop.get(stop.id);
    if (!mine) return stop;
    changed = true;
    const present = new Set(stop.present);
    let updatedAt = stop.updatedAt ?? stop.startedAt;
    for (const mark of mine.sort(byTime)) {
      if (mark.here) {
        // Re-added at the end, as a tap on the record itself would.
        present.delete(mark.travellerId);
        present.add(mark.travellerId);
      } else {
        present.delete(mark.travellerId);
      }
      updatedAt = Math.max(updatedAt, mark.at);
    }
    return { ...stop, present: [...present], updatedAt };
  });
  return changed ? { ...state, stops } : state;
}

/** The mark a tap on this traveller writes: the opposite of what the current stop says now. */
export function toggleMark(state: HeadcountState, travellerId: string, now: number): HeadcountMark {
  const stop = currentStop(state);
  return { at: changedAt(stop.updatedAt ?? stop.startedAt, now), here: !stop.present.includes(travellerId), stopId: stop.id, travellerId };
}

/** A day with its first stop. `id` is given only for a day that is shown before it is saved. */
export function startHeadcount(jobCardId: string, now: number, id = localId('stop')): HeadcountState {
  return {
    day: localDay(now),
    jobCardId,
    stops: [{ id, label: 'Start of day', present: [], startedAt: now, updatedAt: now }],
  };
}

function currentStop(state: HeadcountState) {
  const stop = state.stops.at(-1);
  if (!stop) {
    throw new Error('A headcount always has a stop');
  }
  return stop;
}

/** Starts a new stop with nobody marked. Earlier stops stay for the day's record. */
export function newStop(state: HeadcountState, label: string, now: number): HeadcountState {
  const trimmed = label.trim() || `Stop ${state.stops.length + 1}`;
  return { ...state, stops: [...state.stops, { id: localId('stop'), label: trimmed, present: [], startedAt: now, updatedAt: now }] };
}

function summarizeStop(stop: HeadcountStop, roster: RosterEntry[], batchId?: string): HeadcountSummary {
  const present = new Set(stop.present);
  const counted = roster.filter((entry) => entry.travelling && (!batchId || entry.batchId === batchId));
  const missing = counted.filter((entry) => !present.has(entry.id));
  return {
    expected: counted.length,
    missing,
    present: counted.length - missing.length,
    stopLabel: stop.label,
  };
}

export function summarize(state: HeadcountState, roster: RosterEntry[], batchId?: string): HeadcountSummary {
  return summarizeStop(currentStop(state), roster, batchId);
}

export interface EarlierStop {
  answer: string;
  id: string;
  label: string;
  startedAt: number;
}

/** Today's stops before the current one, newest first, each with its count of the whole group. */
export function earlierStops(state: HeadcountState, roster: RosterEntry[], complete = true): EarlierStop[] {
  return state.stops
    .slice(0, -1)
    .reverse()
    .map((stop) => ({
      answer: headcountAnswer(summarizeStop(stop, roster), { complete }),
      id: stop.id,
      label: stop.label,
      startedAt: stop.startedAt,
    }));
}

/** True when nobody on the roster is travelling: there is no one to count. */
export const nobodyTravelling = (roster: readonly RosterEntry[]) => !roster.some((entry) => entry.travelling);

/**
 * The Today answer: "38 of 41 here", or "All 41 here". Over a roster that did not fully load,
 * "All" would be a promise the app cannot keep, so it is never said.
 */
export function headcountAnswer(summary: Pick<HeadcountSummary, 'expected' | 'present'>, roster: { complete: boolean } = { complete: true }) {
  if (roster.complete && summary.expected > 0 && summary.present === summary.expected) {
    return `All ${summary.expected} here`;
  }
  return `${summary.present} of ${summary.expected} here`;
}

/** Shown beside any count taken over a roster that did not fully load. */
export const PARTIAL_ROSTER_NOTICE = 'Not every traveller could be loaded. Refresh the trip pack before relying on this count.';
