import type { TripDetail, TripSummary } from '@citius/backend/customer';

import { tripStage } from '@/features/trips/model';

import { type ChecklistRow, dueDay, isReady, rowKey } from './model';
import { type Tick, withTicks } from './ticks';

/** On when the traveller asked for reminders of this trip on this phone. */
export const REMINDERS_PREFIX = 'checklist:remind:';
export const remindersKey = (tripId: string) => `${REMINDERS_PREFIX}${tripId}`;

/** 9:00 am on the phone's clock, the day before. */
const REMIND_AT_HOUR = 9;

/** One notification: everything the traveller still has to do that is due the day after it. */
export interface Reminder {
  at: number;
  rows: ChecklistRow[];
}

function reminderTime(dueDate: string | null) {
  const due = dueDay(dueDate);
  if (due === null) return null;
  const day = new Date(due);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, REMIND_AT_HOUR).getTime();
}

/** Midnight after the trip's last day, or never while its dates are not known. */
function tripEnds({ travelEndDate, travelStartDate }: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>) {
  const last = dueDay(travelEndDate) ?? dueDay(travelStartDate);
  if (last === null) return Number.POSITIVE_INFINITY;
  const day = new Date(last);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
}

/**
 * The reminders still to come, soonest first: the traveller's own rows alone, never what Citius has to do, and
 * none after the trip's last day.
 */
export function remindersFor(trip: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>, rows: readonly ChecklistRow[], now: number): Reminder[] {
  const ends = tripEnds(trip);
  const byTime = new Map<number, ChecklistRow[]>();
  for (const row of rows) {
    if (row.kind !== 'traveller' || isReady(row)) continue;
    const at = reminderTime(row.dueDate);
    if (at === null || at <= now || at >= ends) continue;
    byTime.set(at, [...(byTime.get(at) ?? []), row]);
  }
  return [...byTime].map(([at, due]) => ({ at, rows: due })).sort((a, b) => a.at - b.at);
}

/** A trip's reminders from what the phone knows of it; none once it is over or no longer open to this traveller. */
export function tripReminders(detail: TripDetail | null | undefined, ticks: ReadonlyMap<string, Tick>, now: number): Reminder[] {
  if (!detail?.checklist || tripStage(detail.trip, now).phase === 'past') return [];
  return remindersFor(detail.trip, withTicks(detail.trip.tripId, detail.checklist, ticks), now);
}

/** What a trip with reminders on still has to do, by `rowKey`; null while the phone has not read the trip. */
export function openRows(detail: TripDetail | null | undefined, ticks: ReadonlyMap<string, Tick>, now: number): ReadonlySet<string> | null {
  if (detail === undefined) return null;
  if (!detail?.checklist || tripStage(detail.trip, now).phase === 'past') return new Set();
  return new Set(withTicks(detail.trip.tripId, detail.checklist, ticks).filter((row) => row.kind === 'traveller' && !isReady(row)).map(rowKey));
}

/** A reminder the phone has already shown and still lists. */
export interface Shown {
  id: string;
  /** The rows it was about, by `rowKey`. */
  rows: readonly string[];
  tripId: string;
}

/**
 * Which shown reminders to take off the phone: those of a trip that wants none any more (turned off, over, signed
 * out), and those with nothing left to do. One still to be done stays, however often the app is opened.
 * `open` has every trip with reminders on.
 */
export function shownToClear(shown: readonly Shown[], open: ReadonlyMap<string, ReadonlySet<string> | null>) {
  return shown
    .filter(({ rows, tripId }) => {
      const left = open.get(tripId);
      return left === undefined || (left !== null && !rows.some((row) => left.has(row)));
    })
    .map(({ id }) => id);
}

/** A notification the phone holds, or should hold. */
export interface Planned {
  at: number;
  body: string;
  id: string;
  /** The rows it is about, by `rowKey`. */
  rows: readonly string[];
  title: string;
  tripId: string;
}

export const PLANNED_PREFIX = 'citius-checklist:';

/** iOS keeps 64 at most and drops the rest without a word. The app has no others. */
const MOST = 60;

/**
 * What to take off the phone and what to put on it, so that it holds exactly `wanted`. One whose time, words or
 * rows changed is taken off and put back.
 */
export function plannedChanges(held: readonly Planned[], wanted: readonly Planned[]) {
  const next = new Map([...wanted].sort((a, b) => a.at - b.at).slice(0, MOST).map((item) => [item.id, item]));
  const same = (item: Planned) => {
    const other = next.get(item.id);
    return other !== undefined && other.at === item.at && other.body === item.body && other.title === item.title && other.rows.join() === item.rows.join();
  };
  const kept = new Set(held.filter(same).map((item) => item.id));
  return { add: [...next.values()].filter((item) => !kept.has(item.id)), remove: held.filter((item) => !kept.has(item.id)).map((item) => item.id) };
}
