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

/** "Day 2", "Day 2-3", then an optional bracketed date ("(2026-12-07)", "[7 Dec]"), then a separator. */
const DAY_LINE = /^\s*day\s*0*(\d+)(?:\s*[-–]\s*0*(\d+))?\s*(?:[([]\s*([^)\]]*?)\s*[)\]])?\s*[:.)\-–—]?\s*(.*)$/i;
/** A "Day N" that starts a new sentence in the middle of a line. */
const INLINE_DAY = /([.;!?])\s+(?=day\s*\d{1,3}\s*(?:[([]|[:\-–—)]))/gi;
const CLOCK = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?![\d])/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MONTH = /^(\d{1,2})\s*([a-z]{3,9})\.?(?:,?\s*(\d{4}))?$/i;
const MONTH_DAY = /^([a-z]{3,9})\.?\s*(\d{1,2})(?:,?\s*(\d{4}))?$/i;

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

function monthIndex(name: string) {
  const index = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return index >= 0 ? index : null;
}

/** Whether a bracketed date ("2026-12-07", "7 Dec", "Dec 7, 2026") names the day `now` falls on; null when it is no date. */
function namesToday(label: string, now: number) {
  const date = new Date(now);
  const iso = ISO_DATE.exec(label);
  if (iso) return Number(iso[1]) === date.getFullYear() && Number(iso[2]) === date.getMonth() + 1 && Number(iso[3]) === date.getDate();
  const dayFirst = DAY_MONTH.exec(label);
  const monthFirst = dayFirst ? null : MONTH_DAY.exec(label);
  const parts = dayFirst ? { day: dayFirst[1]!, month: dayFirst[2]!, year: dayFirst[3] } : monthFirst ? { day: monthFirst[2]!, month: monthFirst[1]!, year: monthFirst[3] } : null;
  const month = parts ? monthIndex(parts.month) : null;
  if (!parts || month === null) return null;
  return month === date.getMonth() && Number(parts.day) === date.getDate() && (!parts.year || Number(parts.year) === date.getFullYear());
}

/**
 * The programme line for `day`, without its prefix: "Day 2-3: Ubud" answers for days 2 and 3. A
 * line that carries a date answers for that date only (when `now` is given), so a programme whose
 * day numbers start earlier or later than the travel dates still finds today.
 */
export function programmeLine(itineraryText: string, day: number, now?: number) {
  const lines = itineraryText.replace(/\r\n?/g, '\n').replace(INLINE_DAY, '$1\n').split('\n');
  let byNumber: string | null = null;
  for (const raw of lines) {
    const match = DAY_LINE.exec(raw);
    if (!match) continue;
    const text = (match[4] ?? '').trim().replace(/\.$/, '') || null;
    const dated = match[3] && now !== undefined ? namesToday(match[3], now) : null;
    if (dated === true) return text;
    if (dated === false) continue;
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (byNumber === null && day >= from && day <= to) byNumber = text;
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
