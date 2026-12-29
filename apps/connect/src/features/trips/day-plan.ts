import { type LineDate, parseDayLine, programmeLines } from '@citius/core/src/day-line';

import type { TripPack } from '@/features/trip-pack/trip-pack';

import { type NotePack, reportingNote } from './plan-groups-notes';
import { dayOfTrip, tripPhase } from './trips';

/**
 * What is next today, from the trip pack (board picks 23 and 39). The office sends the programme
 * as text, one line per day ("Day 3: Amber Fort, bus 07:30", "Day 2 (2026-12-07): 07:30 coaches
 * leave … 16:00 bazaar walk."), so today's line is found by its date when it carries one, else by
 * its day number. Its clock times are the day's departures, or else those in the reporting note, when every
 * coach has that same note.
 */
export interface DayPlan {
  /** Today's day of the trip, from 1; null when the trip is not on today. */
  day: number | null;
  /** Today's programme line without its "Day 3:" prefix; null when the programme has none. */
  title: string | null;
  /** Today's clock times in order, "07:30" in the app's 24-hour clock (none when the trip is not on today). */
  times: string[];
  totalDays: number | null;
  /** Today's times cannot be told from the text (`isUnclear`): nothing may be said of them. */
  unclear?: true;
  /** The reporting instructions ("Lobby at 07:15"), with their coaches' names when they are not everyone's, or null. */
  note: string | null;
}

const CLOCK = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?![\d])/gi;

/** The same, with the "noon" that may follow "12:00". */
const CLOCK_AND_NOON = new RegExp(`${CLOCK.source}(?:\\s*noon\\b)?`, 'gi');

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

/** A line's "Day N" opening as core's schedule finds it: trimmed, and with a bullet before it or not. */
const openingOf = (line: string) => parseDayLine(line.trim().replace(/^[-•*·]\s*/, ''));

/**
 * The programme line for `day`, without its prefix: "Day 2-3: Ubud" answers for days 2 and 3. A
 * line that carries a date answers for that date only (when `now` is given), so a programme whose
 * day numbers start earlier or later than the travel dates still finds today.
 */
export function programmeLine(itineraryText: string, day: number, now?: number) {
  let byNumber: string | null = null;
  for (const raw of programmeLines(itineraryText)) {
    const line = openingOf(raw);
    if (!line) continue;
    const text = line.text.replace(/\.$/, '') || null;
    const dated = line.date && now !== undefined ? namesToday(line.date, now) : null;
    if (dated === true) return text;
    if (dated === false) continue;
    if (byNumber === null && day >= line.from && day <= line.to) byNumber = text;
  }
  return byNumber;
}

/**
 * Something like a time, as staff type one: any number in any script ("9 am", "0930", "९ बजे", "①"), a
 * clock's picture, or a word for an hour. A number that is no time ("Bus 2") counts too: when in doubt,
 * it is one.
 */
const TIME_WORDS =
  "noon(?:ish)?|mid-?\\s?day|mid-?\\s?night|o\\s?['’‘`]?\\s?clock|half past|quarter (?:to|past)|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|ba?je?y?|बजे|बजकर|दोपहर|आधी रात";
const LIKE_A_TIME = new RegExp(`\\p{N}|[\\u{1F550}-\\u{1F567}]|(?<![\\p{L}\\p{M}])(?:${TIME_WORDS})(?![\\p{L}\\p{M}])`, 'iu');

const SPOKEN_TIME = /(?<![\p{L}\p{M}])(?:noon|mid-?\s?day|mid-?\s?night|o\s?['’‘`]?\s?clock|half past|quarter (?:to|past)|baje|बजे|दोपहर|आधी रात)(?![\p{L}\p{M}])/iu;
/** "1 pm", "at 1", "till 1300", "१:३०": a time `CLOCK` does not read. `§` stands where it read one. */
const UNREAD_TIME = /(?<=[\p{N}§]\s*)[ap]\s?\.?\s?m(?!\p{L})|(?:(?<!\p{L})(?:at|by|till|until)|@)\s*\d{1,2}(?![\p{N}:.]|\s*\p{L})|(?![0-9])\p{Nd}/iu;
/** "1300", "0930 hrs", "AT 1300"; not the number of a flight ("AI 1427"), a room or a bus, a height, or a year. */
const FOUR_FIGURES =
  /(?<!\p{N}|\b(?:(?!AT|BY|IN|IS|ON|OR|TO)[A-Z]{2}|[A-Z]\d|\d[A-Z])[\s-]?|\b(?:[Ff]light|[Rr]oom|[Bb]us|[Cc]oach|[Tt]rain|[Gg]ate|[Nn]o\.?)\s)(?!20[23]\d)(?:[01]\d|2[0-3])[0-5]\d(?!\p{N}|\s?(?:m|mts?|met\p{L}+|ft|feet|kms?|kg)\b)/u;

/**
 * A time that ends a range: after "to", "till", "until" or "up to" wherever they stand, or after a dash
 * that itself follows a time. The end of a session is no stop, and "Leave 08:30 - 14:00 lunch" or "9 -
 * 13:00" cannot be told from one; the number of a bus or a room before the dash can.
 */
const RANGE_END =
  /(?:(?<!\p{L})(?:to|till?|until{1,2}|up[\s-]?to)|(?:(?<!\p{N})\d{1,2}[:.]\d{2}\s*(?:[ap]\.?m\.?|hrs?\.?|hours?|h|noon)?|(?<![\p{N}:.]|(?<!\p{L})(?:flight|room|bus|coach|train|gate|hall|group|batch|platform|terminal|no\.?)\s*)(?:[01]?\d|2[0-3]))\s*[\p{Pd}−])\s*(?:[01]?\d|2[0-4])[:.][0-5]\d(?!\d)/iu;
/** "2.30 hrs drive": a length of time or half past two. */
const LENGTH = /(?<!\d)\d[:.]\d{2}\s*(?:hrs?|hours?)\b\.?\s*(?:drive|journey|ride)\b/i;
/** The same as `RANGE_END` with an hour alone, straight after a time: "09:30 to 11", "09:30-11 session"; not "08:30 - 2 buses leave". */
const RANGE_HOUR =
  /§\s*(?:(?:hrs?|hours?|h)\.?\s*)?(?:to|till?|until|up[\s-]?to|[\p{Pd}−](?!\s+\d+\s+(?!h(?:ou)?rs?\b)\p{L}))\s*(?:[01]?\d|2[0-4])(?:hrs?|h)?(?![\p{N}\p{L}]|[:.]\d)/iu;

/**
 * Whether the clock times in `text` can be told for certain. Not when an hour from 1 to 9 has no
 * leading zero and no am or pm, unless a 24-hour clock stands beside it and it does not run backwards;
 * nor 10 to 12 without am or pm beside a time that has one; nor when a time the app does not read
 * stands among them, one may be a length, or one of them ends a range. A text with no clock time has nothing to be unsure of.
 */
function readsClearly(text: string) {
  const clocks = [...text.matchAll(CLOCK)].map((match) => ({ half: Boolean(match[3]), hour: match[1]!, time: clockText(match[1]!, match[2]!, match[3]) }));
  if (clocks.length === 0) return true;
  if (RANGE_END.test(text) || LENGTH.test(text)) return false;
  const rest = text.replace(CLOCK_AND_NOON, '§');
  if ([SPOKEN_TIME, UNREAD_TIME, FOUR_FIGURES, RANGE_HOUR].some((unread) => unread.test(rest))) return false;
  const halves = clocks.some(({ half }) => half);
  const by24 = clocks.some(({ half, hour }) => !half && (hour.startsWith('0') || Number(hour) > 12));
  return clocks.every(({ half, hour, time }, index) => {
    if (half || hour.startsWith('0') || Number(hour) > 12) return true;
    if (Number(hour) > 9) return !halves;
    return by24 && (index === 0 || clocks[index - 1]!.time <= time);
  });
}

/** A day of the programme with every line under it, blank ones too, as typed. */
export interface TypedDay {
  /** Its times cannot be told, so the day is read as words alone. */
  unclear: boolean;
  /** What follows "Day 3:", and the lines under it. */
  text: string;
}

/** The programme's days in order, each opened as core's schedule opens them. */
function openedDays(itineraryText: string) {
  const days: { opening: NonNullable<ReturnType<typeof parseDayLine>>; under: string[] }[] = [];
  for (const line of programmeLines(itineraryText)) {
    const opening = openingOf(line);
    if (opening) days.push({ opening, under: [] });
    else days.at(-1)?.under.push(line);
  }
  return days;
}

type OpenedDay = ReturnType<typeof openedDays>[number];

/** Something like a time stands under the day's own line, or a time on that line may be another. */
const unclear = ({ opening, under }: OpenedDay) => under.some((line) => LIKE_A_TIME.test(line)) || !readsClearly(opening.text);

export function typedDays(itineraryText: string): TypedDay[] {
  return openedDays(itineraryText).map((day) => {
    const { bracket, date, text } = day.opening;
    // A bracket that is no date is part of the words, as core's schedule has it.
    const first = bracket && !date ? `(${bracket}) ${text}`.trim() : text;
    return { text: [first, ...day.under].join('\n').replace(/^(?:[^\S\n]*\n)+/, '').trimEnd(), unclear: unclear(day) };
  });
}

/** Whether nothing may be said of the times of `day`: any line that answers for it, by date or by number, is enough. */
function isUnclear(itineraryText: string, day: number, now: number) {
  const days = openedDays(itineraryText);
  const dated = days.filter(({ opening }) => opening.date && namesToday(opening.date, now));
  const numbered = days.filter(({ opening }) => !opening.date && day >= opening.from && day <= opening.to);
  return (dated.length > 0 ? dated : numbered).some(unclear);
}

/** A day's own words for a screen, unless they hold something like a time themselves. */
export const wordsWithoutTime = (title: string | null) => (title && !LIKE_A_TIME.test(title) ? title : null);

function parseDayNumber(label: string | null) {
  const match = label ? /^Day (\d+) of (\d+)$/.exec(label) : null;
  return match ? { day: Number(match[1]), total: Number(match[2]) } : null;
}

export function dayPlan(pack: NotePack & Pick<TripPack, 'schedule' | 'travelEndDate' | 'travelStartDate'>, now: number): DayPlan {
  const position = tripPhase(pack, now) === 'today' ? parseDayNumber(dayOfTrip(pack, now)) : null;
  const title = position ? programmeLine(pack.schedule.itineraryText, position.day, now) : null;
  const doubtful = position !== null && isUnclear(pack.schedule.itineraryText, position.day, now);
  const { shared, text: note } = reportingNote(pack);
  const lineTimes = title ? clockTimes(title) : [];
  return {
    day: position?.day ?? null,
    note,
    title,
    // Times are today's only while the trip is on: a finished trip has no departure next.
    times: position && !doubtful ? (lineTimes.length > 0 ? lineTimes : note && shared && readsClearly(note) ? clockTimes(note) : []) : [],
    totalDays: position?.total ?? null,
    ...(doubtful && { unclear: true as const }),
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

/** "in 24 min", "in 1 h 05", "in 3 h", "now". */
export function countdownLabel(minutes: number) {
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${String(rest).padStart(2, '0')}`;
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
