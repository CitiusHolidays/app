import type { ScheduleStep } from '@citius/core/src/schedule';

import type { TripStage } from '@/features/trips/model';
import { planStart } from '@/features/trips/up-next';

/**
 * The day plan as rows for one list: each day's heading, then its stops. The plan is the office's
 * own free text ("Day 3 (2026-12-08): 09:00 team-building at the resort, 15:30 Hawa Mahal visit"),
 * so a stop is only what the text says: a time when the line opens with one, the place, the rest
 * as a note, and a way to the maps app when the place names somewhere. Nothing is added; a part
 * with no words is left out.
 */

export interface PlanStop {
  key: string;
  /** The time as written ("09:00", "3 pm", "09:00–11:00"), or null. */
  time: string | null;
  /** Minutes after midnight of the time's start, to pick the next stop; null without a time. */
  minutes: number | null;
  /** What happens, or where: the words before the first full stop or colon. */
  place: string;
  /** The rest of what the office wrote for it, or null. */
  note: string | null;
  /** A hotel stop: the place says check-in, check-out or overnight. */
  stay: boolean;
  /** Words for a maps search when the place names somewhere ("Hawa Mahal, Jaipur"); null otherwise. */
  mapQuery: string | null;
}

export type StopState = 'done' | 'next' | 'ahead';

export type PlanRow =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'day'; key: string; day: number; step: ScheduleStep }
  | { kind: 'stop'; key: string; day: number; stop: PlanStop; state: StopState; timed: boolean; today: boolean };

export interface NextStop {
  /** The stop's row in `rows`. */
  row: number;
  stop: PlanStop;
  step: ScheduleStep;
  /** On today's day (false: the first stop of a day still to come). */
  today: boolean;
}

export interface DayPlan {
  rows: PlanRow[];
  /** The days, in order: the bar names the one at the top of the list. */
  days: ScheduleStep[];
  next: NextStop | null;
  /** The row the list opens on (today's day, or the next to come); null to open at the top. */
  open: number | null;
}

/** "09:00", "9.30", "15:30", "3:30 pm", "5 pm", "11 a.m." */
const CLOCK = /\b(?:([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*([ap])\.?\s?m\b\.?)?|(1[0-2]|0?[1-9])\s*([ap])\.?\s?m\b\.?)(?![a-z0-9])/gi;
/** The end of a range after a time: "–11:00", " to 6 pm". */
const RANGE_END = /^\s*(?:[-–—]|to)\s*(?=\d)/i;
const LEAD = /^[\s:\-–—,;.]+/;
const TRAIL = /[\s,;:.\-–—]+$/;
const STAY = /\b(?:check[\s-]?in|check[\s-]?out|overnight|night stay|stay (?:at|in|on|overnight))\b/i;
/** Words before a full stop that do not end a sentence ("St. Mary's", "approx. 3 hours"). */
const ABBREVIATIONS = new Set(['approx', 'dr', 'etc', 'jr', 'mr', 'mrs', 'ms', 'mt', 'no', 'nr', 'opp', 'rd', 'st', 'vs']);
/**
 * Capitalised words that name no place: how a programme line opens ("Arrive", "Lunch", "Free")
 * and what it does there. A place has a capitalised word outside this list.
 */
const GENERIC = new Set(
  (
    'a after afternoon all an and arrival arrive at awards back board breakfast by check checkout city day depart departure dinner drive drop ' +
    'end enjoy evening flight fly for free from gala go head here high home in into leisure lunch meet morning night of on optional ' +
    'or our overnight photo pick pickup proceed relax rest return ride shopping sightseeing start sunrise sunset take tea team the ' +
    'then time to tour transfer trip visit walk we welcome with you your'
  ).split(' '),
);

function clockMinutes(hourText: string, minuteText: string | undefined, meridiem: string | undefined) {
  let hour = Number(hourText);
  const minute = minuteText ? Number(minuteText) : 0;
  const half = meridiem?.toLowerCase();
  if (half === 'p' && hour < 12) hour += 12;
  if (half === 'a' && hour === 12) hour = 0;
  return hour * 60 + minute;
}

interface Segment {
  time: string | null;
  minutes: number | null;
  text: string;
}

/**
 * A line as its timed parts: a new part starts at a time that opens the line or follows a comma,
 * semicolon or full stop ("09:00 team-building, 15:30 Hawa Mahal"). A time inside a sentence
 * ("back by 5 pm") stays in its words.
 */
function segments(line: string): Segment[] {
  const starts: { at: number; length: number; minutes: number; time: string }[] = [];
  for (const match of line.matchAll(CLOCK)) {
    const at = match.index;
    const before = line.slice(0, at).trimEnd();
    if (before !== '' && !/[,;.]$/.test(before)) continue;
    let length = match[0].length;
    // "8 pm." ends a sentence: the full stop is not part of the time ("8 a.m." keeps its own).
    let time = match[0].trim().replace(/(\d\s*[ap]m)\.$/i, '$1');
    // "09:00–11:00": the range's end belongs to the same time.
    const rest = line.slice(at + length);
    const range = RANGE_END.exec(rest);
    if (range) {
      const end = new RegExp(CLOCK.source, 'iy');
      end.lastIndex = range[0].length;
      const second = end.exec(rest);
      if (second) {
        length += range[0].length + second[0].length;
        time = `${time}–${second[0].trim()}`;
      }
    }
    const minutes = match[1] !== undefined ? clockMinutes(match[1], match[2], match[3]) : clockMinutes(match[4]!, undefined, match[5]);
    starts.push({ at, length, minutes, time });
  }
  if (starts.length === 0) return [{ minutes: null, text: line, time: null }];
  const parts: Segment[] = [];
  const opening = line.slice(0, starts[0]!.at).replace(TRAIL, '');
  if (opening) parts.push({ minutes: null, text: opening, time: null });
  starts.forEach((start, index) => {
    const end = starts[index + 1]?.at ?? line.length;
    const text = line.slice(start.at + start.length, end).replace(LEAD, '').replace(/[\s,;]+$/, '');
    const previous = parts.at(-1);
    // "Dinner, 8 pm.": a time with no words of its own is the time of the words before it.
    if (!text.replace(TRAIL, '') && previous && previous.time === null) {
      previous.time = start.time;
      previous.minutes = start.minutes;
      return;
    }
    parts.push({ minutes: start.minutes, text: text || start.time, time: text ? start.time : null });
  });
  return parts;
}

/** Where the first sentence ends ("Arrive in Srinagar. Houseboat…"), or the first ": ", or -1. */
function placeEnd(text: string) {
  const colon = text.indexOf(': ');
  const sentence = /([.!?])\s+/g;
  for (const match of text.matchAll(sentence)) {
    const word = text.slice(0, match.index).split(/\s+/).pop()?.toLowerCase() ?? '';
    const after = text[match.index + match[0].length] ?? '';
    if (ABBREVIATIONS.has(word) || /[a-z]/.test(after)) continue;
    return colon >= 0 && colon < match.index ? { at: colon, skip: 2 } : { at: match.index, skip: match[0].length };
  }
  return colon >= 0 ? { at: colon, skip: 2 } : null;
}

/** The place and its note: "Mughal gardens: Nishat and Shalimar." → "Mughal gardens" + "Nishat and Shalimar." */
function placeAndNote(text: string) {
  const end = placeEnd(text);
  let place = (end ? text.slice(0, end.at) : text).replace(TRAIL, '').trim();
  let note = end ? text.slice(end.at + end.skip).trim() : '';
  // "Amber Fort (elephant ride optional)": the bracket is a note on the place.
  const bracket = /^(.*\S)\s*\(([^()]+)\)$/.exec(place);
  if (bracket && !note) {
    place = bracket[1]!;
    note = bracket[2]!.trim();
  }
  return { note: note || null, place };
}

function bare(word: string) {
  return word.replace(/^["'‘“]+|["'’”.,!?]+$/g, '').replace(/['’]s$/i, '');
}

/**
 * Words for a maps search, when the place names somewhere: a capitalised word that is not how a
 * line opens ("Arrive", "Lunch"). The words around the name that say what happens there go
 * ("Arrive in Srinagar" → "Srinagar"; "Hawa Mahal visit" → "Hawa Mahal"), and the trip's
 * destination is added unless the place already says it.
 */
export function mapQuery(place: string, destination: string) {
  const words = place.split(/\s+/).filter(Boolean);
  const named = words.some((word) => {
    const clean = bare(word);
    return /^[A-ZÀ-Þ]/.test(clean) && !GENERIC.has(clean.toLowerCase());
  });
  if (!named) return null;
  const generic = (word: string | undefined) => word !== undefined && GENERIC.has(bare(word).toLowerCase());
  let from = 0;
  let to = words.length;
  while (from < to && generic(words[from])) from += 1;
  while (to > from && generic(words[to - 1])) to -= 1;
  const name = words.slice(from, to).join(' ').replace(TRAIL, '');
  const where = destination.trim();
  return where && !name.toLowerCase().includes(where.toLowerCase()) ? `${name}, ${where}` : name;
}

/** The maps app's search for `query`: Apple Maps on iOS, the phone's maps app on Android. */
export function mapUrl(os: string, query: string) {
  const q = encodeURIComponent(query);
  return os === 'ios' ? `https://maps.apple.com/?q=${q}` : `geo:0,0?q=${q}`;
}

/** A day's text as its stops, in the order written. */
export function dayStops(text: string, destination: string, keyPrefix: string): PlanStop[] {
  const stops: PlanStop[] = [];
  for (const line of text.split('\n')) {
    for (const segment of segments(line.trim())) {
      const { note, place } = placeAndNote(segment.text.trim());
      if (!place && !note) continue;
      const shown = place || note || '';
      stops.push({
        key: `${keyPrefix}-${stops.length}`,
        mapQuery: mapQuery(shown, destination),
        minutes: segment.minutes,
        note: place ? note : null,
        place: shown,
        stay: STAY.test(shown),
        time: segment.time,
      });
    }
  }
  return stops;
}

/** Minutes after local midnight of `now`. */
export function minuteOfDay(now: number) {
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * The next stop (board pick 23): on today's day, the first timed stop not yet begun; once today's
 * times have passed, or before the trip starts, the first stop of the next day to come. A day
 * whose stops carry no times cannot say which is next, so it names none. Null for a trip that is
 * over, or a plan with no dated stops left.
 */
function pickNext(days: { stops: PlanStop[]; step: ScheduleStep }[], minutes: number) {
  const todayAt = days.findIndex((day) => day.step.state === 'current');
  if (todayAt >= 0) {
    const today = days[todayAt]!;
    const timed = today.stops.filter((stop) => stop.minutes !== null);
    if (timed.length === 0 && today.stops.length > 0) return null;
    const stop = timed.find((item) => item.minutes! >= minutes);
    if (stop) return { day: todayAt, stop, today: true };
  }
  for (let index = Math.max(0, todayAt + 1); index < days.length; index += 1) {
    const day = days[index]!;
    if (day.step.state === 'upcoming' && day.stops.length > 0) return { day: index, stop: day.stops[0]!, today: false };
  }
  return null;
}

/**
 * The whole plan as list rows, the next stop and where the list opens. `minutes` is the time of
 * day now; the steps' own `state` carries the date.
 */
export function dayPlan(steps: readonly ScheduleStep[], options: { destination: string; minutes: number; phase: TripStage['phase'] }): DayPlan {
  const days: { stops: PlanStop[]; step: ScheduleStep }[] = [];
  for (const step of steps) {
    if (step.dayLabel) days.push({ step, stops: dayStops(step.text, options.destination, step.key) });
  }
  const next = pickNext(days, options.minutes);
  const rows: PlanRow[] = [];
  const dayRows = new Map<string, number>();
  let nextRow = -1;
  let day = 0;
  for (const step of steps) {
    if (!step.dayLabel) {
      if (step.text.trim()) rows.push({ key: step.key, kind: 'text', text: step.text });
      continue;
    }
    const { stops } = days[day]!;
    dayRows.set(step.key, rows.length);
    rows.push({ day, key: step.key, kind: 'day', step });
    const timed = stops.some((stop) => stop.minutes !== null);
    const current = step.state === 'current';
    // Today's stops before the next one are done; all of them once its times have passed.
    const doneBefore = current ? (next?.day === day ? stops.indexOf(next.stop) : timed ? stops.length : 0) : 0;
    stops.forEach((stop, index) => {
      const isNext = next?.stop === stop;
      if (isNext) nextRow = rows.length;
      const state: StopState = isNext ? 'next' : step.state === 'done' || index < doneBefore ? 'done' : 'ahead';
      rows.push({ day, key: stop.key, kind: 'stop', state, stop, timed, today: current });
    });
    day += 1;
  }
  const dated = days.map((item) => item.step);
  // Open on today, or the next day to come; at the top when that is the first day.
  const startStep = steps[planStart(steps, options.phase)];
  const startRow = startStep ? dayRows.get(startStep.key) : undefined;
  const firstDayRow = rows.findIndex((row) => row.kind === 'day');
  const open = startRow === undefined || startRow === firstDayRow ? null : startRow;
  return {
    days: dated,
    next: next && nextRow >= 0 ? { row: nextRow, step: days[next.day]!.step, stop: next.stop, today: next.today } : null,
    open,
    rows,
  };
}
