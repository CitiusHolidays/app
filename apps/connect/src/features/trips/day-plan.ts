import type { TripPack } from '@/features/trip-pack/trip-pack';

import { dayOfTrip, tripPhase } from './trips';

/**
 * What is next today, from the trip pack (board picks 23 and 39). The office sends the programme
 * as text ("Day 3: Amber Fort, bus 07:30"), so today's line is found by its day number, and the
 * time is the first clock time in it, or else in the tour manager's reporting note.
 */
export interface DayPlan {
  /** Today's day of the trip, from 1; null when the trip is not on today. */
  day: number | null;
  /** Today's programme line without its "Day 3:" prefix; null when the programme has none. */
  title: string | null;
  /** "07:30" in the app's 24-hour clock, or null (always null when the trip is not on today). */
  time: string | null;
  totalDays: number | null;
  /** The tour manager's reporting instructions ("Lobby at 07:30"), or null. */
  note: string | null;
}

const DAY_LINE = /^\s*day\s*0*(\d+)(?:\s*[-–]\s*0*(\d+))?\s*[:.)\-–—]?\s*(.*)$/i;
const CLOCK = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?![\d])/i;

/** The first clock time in `text`, as "HH:MM", or null. "7:30 pm" reads as "19:30". */
export function firstTime(text: string) {
  const match = CLOCK.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2]!;
  const half = match[3]?.toLowerCase().replace(/\./g, '');
  if (half === 'pm' && hour < 12) hour += 12;
  if (half === 'am' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

/** The programme line for `day`, without its prefix: "Day 2-3: Ubud" answers for days 2 and 3. */
export function programmeLine(itineraryText: string, day: number) {
  for (const raw of itineraryText.split(/\r?\n/)) {
    const match = DAY_LINE.exec(raw);
    if (!match) continue;
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (day >= from && day <= to) {
      const text = (match[3] ?? '').trim().replace(/\.$/, '');
      return text || null;
    }
  }
  return null;
}

function parseDayNumber(label: string | null) {
  const match = label ? /^Day (\d+) of (\d+)$/.exec(label) : null;
  return match ? { day: Number(match[1]), total: Number(match[2]) } : null;
}

export function dayPlan(pack: Pick<TripPack, 'contacts' | 'schedule' | 'travelEndDate' | 'travelStartDate'>, now: number): DayPlan {
  const position = tripPhase(pack, now) === 'today' ? parseDayNumber(dayOfTrip(pack, now)) : null;
  const title = position ? programmeLine(pack.schedule.itineraryText, position.day) : null;
  const note =
    pack.contacts
      .filter((contact) => contact.role.startsWith('Tour manager') && contact.note)
      .map((contact) => contact.note!.trim())
      .find(Boolean) ?? null;
  return {
    day: position?.day ?? null,
    note,
    // A time is today's only while the trip is on: a finished trip has no departure next.
    time: position ? ((title ? firstTime(title) : null) ?? (note ? firstTime(note) : null)) : null,
    title,
    totalDays: position?.total ?? null,
  };
}

/** Whole minutes from `now` to today's `time` ("07:30"), or null once it has passed. */
export function minutesUntil(time: string | null, now: number) {
  if (!time) return null;
  const [hour, minute] = time.split(':').map(Number);
  const at = new Date(now);
  at.setHours(hour ?? 0, minute ?? 0, 0, 0);
  const minutes = Math.ceil((at.getTime() - now) / 60_000);
  return minutes >= 0 ? minutes : null;
}

/** "in 24 min", "in 1 h 05", "now". */
export function countdownLabel(minutes: number) {
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `in ${hours} h ${String(minutes % 60).padStart(2, '0')}`;
}
