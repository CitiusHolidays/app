import { type LineDate, parseDayLine, programmeLines } from '@citius/core/src/day-line';

import type { TripPack } from '@/features/trip-pack/trip-pack';

import { dayOfTrip, tripPhase } from './trips';

/**
 * What is next today, from the trip pack (board picks 23 and 39). The office sends the programme
 * as text, one line per day ("Day 3: Amber Fort, bus 07:30", "Day 2 (2026-12-07): 07:30 coaches
 * leave … 16:00 bazaar walk."), so today's line is found by its date when it carries one, else by
 * its day number. Its clock times, or else those in the tour manager's reporting note, are the
 * day's departures.
 */
export interface DayPlan {
  /** Today's day of the trip, from 1; null when the trip is not on today. */
  day: number | null;
  /** Today's programme line without its "Day 3:" prefix; null when the programme has none. */
  title: string | null;
  /** Today's clock times in order, "07:30" in the app's 24-hour clock (none when the trip is not on today). */
  times: string[];
  totalDays: number | null;
  /** The tour manager's reporting instructions ("Lobby at 07:15"), or null. */
  note: string | null;
}

const CLOCK = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?![\d])/gi;

function clockText(hourText: string, minute: string, halfText: string | undefined) {
  let hour = Number(hourText);
  const half = halfText?.toLowerCase().replace(/\./g, '');
  if (half === 'pm' && hour < 12) hour += 12;
  if (half === 'am' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

/** Every clock time in `text`, in order, as "HH:MM". "7:30 pm" reads as "19:30". */
export function clockTimes(text: string) {
  return [...text.matchAll(CLOCK)].map((match) => clockText(match[1]!, match[2]!, match[3]));
}

/** The first clock time in `text`, as "HH:MM", or null. */
export function firstTime(text: string) {
  return clockTimes(text)[0] ?? null;
}

const LEADING_CLOCK = /^\s*([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?!\d)\s*(?:[-–—:,·|]\s*)?/i;

/**
 * `line` without its opening clock time when that is `time`, the one the hero already shows:
 * "09:00 team-building at the resort, 15:30 …" under "09:00" reads "Team-building at the resort,
 * 15:30 …". Later times stay; a line that is only the time stays as it is.
 */
export function withoutLeadingTime(line: string, time: string | null) {
  const match = time ? LEADING_CLOCK.exec(line) : null;
  if (!match || clockText(match[1]!, match[2]!, match[3]) !== time) return line;
  const rest = line.slice(match[0].length).trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : line;
}

/** Whether a line's bracketed date names the day `now` falls on. */
function namesToday(date: LineDate, now: number) {
  const today = new Date(now);
  return date.month === today.getMonth() && date.day === today.getDate() && (date.year === null || date.year === today.getFullYear());
}

/**
 * The programme line for `day`, without its prefix: "Day 2-3: Ubud" answers for days 2 and 3. A
 * line that carries a date answers for that date only (when `now` is given), so a programme whose
 * day numbers start earlier or later than the travel dates still finds today.
 */
export function programmeLine(itineraryText: string, day: number, now?: number) {
  let byNumber: string | null = null;
  for (const raw of programmeLines(itineraryText)) {
    const line = parseDayLine(raw);
    if (!line) continue;
    const text = line.text.replace(/\.$/, '') || null;
    const dated = line.date && now !== undefined ? namesToday(line.date, now) : null;
    if (dated === true) return text;
    if (dated === false) continue;
    if (byNumber === null && day >= line.from && day <= line.to) byNumber = text;
  }
  return byNumber;
}

function parseDayNumber(label: string | null) {
  const match = label ? /^Day (\d+) of (\d+)$/.exec(label) : null;
  return match ? { day: Number(match[1]), total: Number(match[2]) } : null;
}

export function dayPlan(pack: Pick<TripPack, 'contacts' | 'schedule' | 'travelEndDate' | 'travelStartDate'>, now: number): DayPlan {
  const position = tripPhase(pack, now) === 'today' ? parseDayNumber(dayOfTrip(pack, now)) : null;
  const title = position ? programmeLine(pack.schedule.itineraryText, position.day, now) : null;
  const note =
    pack.contacts
      .filter((contact) => contact.role.startsWith('Tour manager') && contact.note)
      .map((contact) => contact.note!.trim())
      .find(Boolean) ?? null;
  const lineTimes = title ? clockTimes(title) : [];
  return {
    day: position?.day ?? null,
    note,
    title,
    // Times are today's only while the trip is on: a finished trip has no departure next.
    times: position ? (lineTimes.length > 0 ? lineTimes : note ? clockTimes(note) : []) : [],
    totalDays: position?.total ?? null,
  };
}

/** The first of today's `times` not yet passed at `now` (one due this minute counts), or null. */
export function upcomingTime(times: readonly string[], now: number) {
  return times.find((time) => minutesUntil(time, now) !== null) ?? null;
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

export interface RunStop {
  time: string;
  what: string;
}

/**
 * Today's line as its timed stops, when it opens with a time and names two or more: "09:00
 * team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night" reads as three stops,
 * each its time and what happens then. Any other line is not a run (empty), and stays one line.
 */
export function dayRun(title: string | null): RunStop[] {
  if (!title || !LEADING_CLOCK.test(title)) return [];
  const clocks = [...title.matchAll(CLOCK)];
  if (clocks.length < 2) return [];
  const stops = clocks.map((match, index) => {
    const from = match.index + match[0].length;
    const to = clocks[index + 1]?.index ?? title.length;
    const what = title
      .slice(from, to)
      .replace(/^[\s\-–—:,·|]+/, '')
      .replace(/[\s,;.…·|\-–—]+(and|then)?[\s,;.…]*$/i, '')
      .trim();
    return { time: clockText(match[1]!, match[2]!, match[3]), what: what ? what.charAt(0).toUpperCase() + what.slice(1) : '' };
  });
  return stops.every((stop) => stop.what) ? stops : [];
}
