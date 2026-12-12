import { localDay } from '@/features/headcount/headcount';
import type { PackStatus } from '@/features/trip-pack/pack-status';
import type { RosterEntry, TripPack } from '@/features/trip-pack/trip-pack';
import type { TripSummary } from '@/features/trips/trips-context';

/**
 * The selected trip as if it were under way today, for screenshots of mockup A's Today and roster
 * (specimen builds only, `trip: 'underway'`). Shown on this phone only and never saved or sent:
 *
 * - its dates run from yesterday to two days on, so today is day 2;
 * - today's programme has a stop passed, a stop 40 minutes from now (Up next's "in 40 min"), and
 *   later ones, so the day's run shows each state;
 * - each traveller has an invented number and a calling state, so roster rows show the signal
 *   beside the Call button.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** "15:30" for a moment today, rounded down to five minutes so the countdown reads whole. */
function clock(at: number) {
  const date = new Date(at);
  const minutes = Math.floor(date.getMinutes() / 5) * 5;
  return `${String(date.getHours()).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Today's programme line, with times around `now`: two passed, the next in about 40 minutes, one
 * later. Every time stays inside today (a programme line never runs past midnight), so late in the
 * evening the last stop comes sooner and early in the morning the first two sit just after 00:00.
 */
export function underwayProgramme(now: number) {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const last = new Date(now).setHours(23, 55, 0, 0);
  const today = (at: number) => clock(Math.min(Math.max(at, start), last));
  const next = now + 40 * 60 * 1000 + 4 * 60 * 1000;
  const later = Math.min(next + 2 * HOUR, last);
  return [
    `Day 1 (${localDay(now - DAY)}): Arrive and check in.`,
    `Day 2 (${localDay(now)}): ${today(now - 3 * HOUR)} coaches leave for Amber Fort, ${today(now - HOUR)} lunch at the palace, ${today(next)} Hawa Mahal visit, ${today(later)} bazaar walk.`,
    `Day 3 (${localDay(now + DAY)}): City Palace and the farewell dinner.`,
    `Day 4 (${localDay(now + 2 * DAY)}): Depart.`,
  ].join('\n');
}

const CALLING = ['Done', 'Done', 'No response', 'Pending'] as const;

/** An invented, undialable-looking number (the 90000 range the fixtures use) and a calling state. */
function withPhone(entry: RosterEntry, index: number): RosterEntry {
  return { ...entry, callingStatus: CALLING[index % CALLING.length]!, phone: entry.phone || `+9190000${String(10000 + index).slice(-5)}` };
}

export function underwayPack(pack: TripPack, now: number): TripPack {
  return {
    ...pack,
    roster: pack.roster.map(withPhone),
    schedule: { ...pack.schedule, itineraryText: underwayProgramme(now) },
    travelEndDate: localDay(now + 2 * DAY),
    travelStartDate: localDay(now - DAY),
  };
}

export function underwaySummary<T extends Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>>(trip: T, now: number): T {
  return { ...trip, travelEndDate: localDay(now + 2 * DAY), travelStartDate: localDay(now - DAY) };
}

/** A pack status with its pack under way; a status with no pack stays as it is. */
export function underwayStatus(status: PackStatus, now: number): PackStatus {
  return 'pack' in status && status.pack ? ({ ...status, pack: underwayPack(status.pack, now) } as PackStatus) : status;
}
