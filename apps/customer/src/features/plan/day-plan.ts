import type { ScheduleStep } from '@citius/core/src/schedule';

import type { TripStage } from '@/features/trips/model';
import { planStart } from '@/features/trips/up-next';

/**
 * The day plan as rows for one list: each day's heading, then its stops. The plan is the office's
 * own free text ("Day 3: Dealers conference at the hotel ballroom, 09:30 to 13:00. Evening beach
 * dinner."), so a stop is only what the text says: its time, the place, the rest as a note, and a
 * way to the maps app when the place names somewhere. Nothing is added; a part with no words is
 * left out.
 */

export interface PlanStop {
  key: string;
  /** The time as written ("09:00", "3 pm", "09:30–13:00"), or null. */
  time: string | null;
  /** Minutes after midnight of the time's start, to order the stop against the clock; null without a time. */
  minutes: number | null;
  /** Minutes after midnight of a range's end ("09:30–13:00" → 780); null without one. */
  end: number | null;
  /** What happens, or where: the words before the first full stop or colon. */
  place: string;
  /** Where to meet for it ("Hotel lobby"): only from the plan's own days, never read out of the text. */
  meetingPoint?: string | null;
  /** The rest of what the office wrote for it, or null. */
  note: string | null;
  /** A hotel stop: the place says check-in, check-out or overnight. */
  stay: boolean;
  /** Words for a maps search when the place names somewhere ("Nusa Penida, Bali"); null otherwise. */
  mapQuery: string | null;
}

/** A day of the plan. `title` and `stops` are there only when the server sent the plan's days (`planSchedule`). */
export interface PlanStep extends ScheduleStep {
  /** On the first dated day: what the plan says outside its days, which helps to find its places. It goes where the days go. */
  aside?: readonly string[];
  stops?: PlanStop[];
  title?: string | null;
}

/** Done, happening now, the next one, or still to come. */
export type StopState = 'done' | 'now' | 'next' | 'ahead';

export type PlanRow =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'day'; key: string; day: number; step: PlanStep }
  | { kind: 'stop'; key: string; day: number; stop: PlanStop; state: StopState; timed: boolean; today: boolean };

export interface NextStop {
  /** The stop's row in `rows`. */
  row: number;
  stop: PlanStop;
  step: PlanStep;
  /** On today's day (false: the first stop of a day still to come). */
  today: boolean;
}

export interface DayPlan {
  rows: PlanRow[];
  /** The days, in order: the bar names the one at the top of the list. */
  days: PlanStep[];
  /** Where the trip goes, as its days' places are looked for there. */
  destination: string;
  /** The stop happening now, on today's day. */
  now: NextStop | null;
  next: NextStop | null;
  /** The row the list opens on (today's day, or the next to come); null to open at the top. */
  open: number | null;
}

/** "09:00", "9.30", "15:30", "3:30 pm", "5 pm", "11 a.m." */
const CLOCK = /\b(?:([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*([ap])\.?\s?m\b\.?)?|(1[0-2]|0?[1-9])\s*([ap])\.?\s?m\b\.?)(?![a-z0-9])/gi;
/** The end of a range after a time: "–11:00", "-13:00", " to 6 pm". */
const RANGE_END = /^\s*(?:[-–—]|to)\s*(?=\d)/i;
/** A deadline, not a start ("check out by 11:00", "back before 6 pm"): the time stays in the words. */
const DEADLINE = /\b(?:by|before|until|till|latest)\s*$/i;
const LEAD = /^[\s:\-–—,;.]+/;
const TRAIL = /[\s,;:.\-–—]+$/;
const STAY = /\b(?:check[\s-]?in|check[\s-]?out|overnight|night stay|stay (?:at|in|on|overnight))\b/i;
/** A night or a stay on the way, "Overnight train to Varanasi", "Overnight in the AC bus": there is no hotel in it. */
const ON_THE_WAY =
  /\b(?:overnight|stay)(?:\s+(?:stay|in|on|by|aboard|onboard|board|the|a|an|our|your|ac|luxury|sleeper|volvo))*\s+(?:trains?|bus(?:es)?|coach|volvo|sleeper|flights?|ferry|ship|cruise|journey|drive)\b(?!\s+(?:station|stand|stop|terminal)\b)/gi;
/** Words before a full stop that do not end a sentence ("St. Mary's", "approx. 3 hours", "9.15 a.m. Breakfast"). */
const ABBREVIATIONS = new Set(['a.m', 'approx', 'dr', 'etc', 'jr', 'mr', 'mrs', 'ms', 'mt', 'no', 'nr', 'opp', 'p.m', 'rd', 'st', 'vs']);
/**
 * Capitalised words that name no place: how a programme line opens ("Arrive", "Lunch", "Free"),
 * what it does there, and a label that is no place ("Note:"). A run of capitalised words that
 * names a place drops these from its ends ("Arrive Denpasar" → "Denpasar").
 */
const GENERIC = new Set(
  (
    'a after afternoon all an and arrival arrive at awards back beach board breakfast by check checkout city coach conference cruise day ' +
    'depart departure dinner dress drive drop end enjoy evening flight fly for free from gala go head here high home important in into ' +
    'leisure lobby lunch meet meeting morning night note notes of on optional or our out overnight photo pick pickup please proceed relax ' +
    'reminder rest return ride session shopping sightseeing start sunrise sunset take tea team the then time to tour transfer trip visit ' +
    'walk we welcome with you your'
  ).split(' '),
);

/** A line about the hotel, by its words: a check-in, a check-out or a night. It does not say that anyone sleeps there. */
export function isStay(place: string) {
  return STAY.test(place.replace(ON_THE_WAY, ''));
}

const CAPITAL = /^[A-ZÀ-Þ]/;

function clockMinutes(hourText: string, minuteText: string | undefined, meridiem: string | undefined) {
  let hour = Number(hourText);
  const minute = minuteText ? Number(minuteText) : 0;
  const half = meridiem?.toLowerCase();
  if (half === 'p' && hour < 12) hour += 12;
  if (half === 'a' && hour === 12) hour = 0;
  return hour * 60 + minute;
}

function matchMinutes(match: RegExpExecArray | RegExpMatchArray) {
  return match[1] !== undefined ? clockMinutes(match[1], match[2], match[3]) : clockMinutes(match[4]!, undefined, match[5]);
}

interface Clock {
  /** Where the time starts and ends in its text. */
  at: number;
  to: number;
  time: string;
  minutes: number;
  end: number | null;
}

/**
 * The time the up-next card leads with ("11:00"), for a plan written as text: one said of the first
 * thing the day names, as the card's title opens with it. Its start, or else a deadline ("Check out
 * by 11:00 and fly home"). A time further on belongs to something else ("Mughal gardens", then
 * "Coach leaves 16:30"), so a day with only that gives none.
 */
export function firstClock(text: string): string | null {
  const [line = ''] = text.split('\n');
  const first = pieces(sentences(line)[0] ?? '')[0] ?? '';
  const start = clocks(first)[0];
  if (start) return start.time.split('–')[0]!;
  const match = new RegExp(CLOCK.source, 'i').exec(first);
  // "8 pm." ends a sentence: the full stop is not part of the time ("8 a.m." keeps its own).
  return match ? match[0].trim().replace(/(\d\s*[ap]m)\.$/i, '$1') : null;
}

/** The times in a piece of text, a range as one ("09:30 to 13:00"); a deadline ("by 11:00") is no time. */
function clocks(text: string): Clock[] {
  const found: Clock[] = [];
  for (const match of text.matchAll(CLOCK)) {
    const at = match.index;
    if (found.some((clock) => at < clock.to) || DEADLINE.test(text.slice(0, at))) continue;
    // "8 pm." ends a sentence: the full stop is not part of the time ("8 a.m." keeps its own).
    let time = match[0].trim().replace(/(\d\s*[ap]m)\.$/i, '$1');
    let to = at + time.length;
    let end: number | null = null;
    const range = RANGE_END.exec(text.slice(to));
    if (range) {
      const second = new RegExp(CLOCK.source, 'iy');
      second.lastIndex = to + range[0].length;
      const tail = second.exec(text);
      if (tail) {
        const last = tail[0].trim().replace(/(\d\s*[ap]m)\.$/i, '$1');
        time = `${time}–${last}`;
        to = tail.index + last.length;
        end = matchMinutes(tail);
      }
    }
    found.push({ at, end, minutes: matchMinutes(match), time, to });
  }
  return found;
}

/** Where a sentence ends after `from` in `text` ("…ballroom. Evening…"), skipping abbreviations; -1 for none. */
function sentenceEnd(text: string, from: number) {
  const sentence = /([.!?])\s+/g;
  sentence.lastIndex = from;
  for (let match = sentence.exec(text); match; match = sentence.exec(text)) {
    const word = text.slice(0, match.index).split(/\s+/).pop()?.toLowerCase() ?? '';
    const after = text[match.index + match[0].length] ?? '';
    if (ABBREVIATIONS.has(word) || /[a-z]/.test(after)) continue;
    return { at: match.index, skip: match[0].length };
  }
  return null;
}

/** A line as its sentences, each with its full stop. */
function sentences(line: string) {
  const parts: string[] = [];
  let from = 0;
  for (let end = sentenceEnd(line, 0); end; end = sentenceEnd(line, from)) {
    parts.push(line.slice(from, end.at + 1).trim());
    from = end.at + end.skip;
  }
  parts.push(line.slice(from).trim());
  return parts.filter(Boolean);
}

/**
 * A sentence as the parts that open with their own time. A sentence that opens with a time is a
 * list of timed stops ("09:00 team-building, 15:30 Hawa Mahal visit"), split at each time after a
 * comma or semicolon; any sentence splits at a time after a semicolon ("Arrive; 15:00 Shikara
 * ride"). A time anywhere else ("Dealers conference, 09:30 to 13:00") belongs to its sentence.
 */
function pieces(sentence: string) {
  const found = clocks(sentence);
  const list = found[0]?.at === 0;
  const cuts = found
    .filter((clock) => clock.at > 0)
    .filter((clock) => (list ? /[,;]\s*$/ : /;\s*$/).test(sentence.slice(0, clock.at)))
    .map((clock) => clock.at);
  return [0, ...cuts].map((at, index) => sentence.slice(at, cuts[index] ?? sentence.length).trim());
}

/** The words of a stop with its own time taken out where the time stands apart ("09:00 Breakfast", "Dinner, 8 pm."). */
function wordsWithout(text: string, clock: Clock | undefined) {
  if (!clock) return text;
  if (clock.at === 0) return text.slice(clock.to).replace(LEAD, '');
  const before = text.slice(0, clock.at);
  const after = text.slice(clock.to);
  // A time set off at the end of its sentence ("…ballroom, 09:30 to 13:00."): keep the sentence's end.
  if (/[,;(\-–—]\s*$/.test(before) && /^[\s).!?,;]*$/.test(after)) {
    return `${before.replace(/[\s,;(\-–—]+$/, '')}${after.replace(/[\s),;]/g, '')}`;
  }
  // A time that closes its sentence after "at" or "from" ("Coach leaves the lobby at 07:15."): the
  // card shows the time, so the words end before it. With nothing else in the sentence they stay.
  const lead = /\s+(?:at|from)\s*$/i;
  if (lead.test(before) && /\w/.test(before.replace(lead, '')) && /^[\s.!?]*$/.test(after)) {
    return `${before.replace(lead, '')}${after.trim()}`;
  }
  return text;
}

interface Draft {
  pieces: string[];
  clock: Clock | null;
  /** Which piece the time is in. */
  timedPiece: number;
}

/**
 * A line as its stops. A stop is a sentence and the ones after it, as its place and note,
 * until a sentence opens with a time or the stop already has its time: a time anywhere in a
 * sentence is its stop's, and what is written after a timed sentence comes later in the day
 * ("Conference, 09:30 to 13:00. Evening beach dinner." is two stops; "Nusa Penida day cruise.
 * Coach leaves the lobby at 07:15." is one, at 07:15).
 */
function lineStops(line: string) {
  const drafts: Draft[] = [];
  for (const sentence of sentences(line)) {
    for (const piece of pieces(sentence)) {
      const found = clocks(piece);
      const current = drafts.at(-1);
      const draft: Draft = !current || found[0]?.at === 0 || current.clock ? { clock: null, pieces: [], timedPiece: -1 } : current;
      if (draft !== current) drafts.push(draft);
      draft.pieces.push(piece);
      if (!draft.clock && found[0]) {
        draft.clock = found[0];
        draft.timedPiece = draft.pieces.length - 1;
      }
    }
  }
  return drafts.map((draft) => ({
    clock: draft.clock,
    text: draft.pieces
      .map((piece, index) => (index === draft.timedPiece && draft.clock ? wordsWithout(piece, draft.clock) : piece))
      .join(' ')
      .replace(/[\s,;]+$/, '')
      .trim(),
  }));
}

/** Where the place ends: the first sentence, or the first ": " before it; null for neither. */
function placeEnd(text: string) {
  const colon = text.indexOf(': ');
  const sentence = sentenceEnd(text, 0);
  if (colon >= 0 && (!sentence || colon < sentence.at)) return { at: colon, label: true, skip: 2 };
  return sentence ? { at: sentence.at, label: false, skip: sentence.skip } : null;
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
  return { label: end?.label ?? false, note: note || null, place };
}

function bare(word: string) {
  return word.replace(/^["'‘“(]+|["'’”.,;:!?)]+$/g, '').replace(/['’]s$/i, '');
}

function isGeneric(word: string) {
  return GENERIC.has(bare(word).toLowerCase());
}

/** Of the generic words, those a name can open or end with: "City Palace", "The Ridge", "Night Safari", "Kuta Beach". */
const OPENS_NAME = new Set(['a', 'beach', 'city', 'high', 'night', 'sunrise', 'sunset', 'tea', 'the']);
const ENDS_NAME = new Set(['beach', 'city', 'walk']);

/** `words[from, to)` without the generic words at its ends, or null when nothing but such words is there. */
function trimmed(words: string[], from: number, to: number) {
  const isNamed = (word: string, partOfName: Set<string>) => !isGeneric(word) || (CAPITAL.test(bare(word)) && partOfName.has(bare(word).toLowerCase()));
  let start = from;
  let end = to;
  while (start < end && !isNamed(words[start]!, OPENS_NAME)) start += 1;
  while (end > start && !isNamed(words[end - 1]!, ENDS_NAME)) end -= 1;
  return words.slice(start, end).some((word) => !isGeneric(word)) ? { end, start } : null;
}

const HOUSE = /^(?:bar|cafe|hotel|inn|resort|restaurant)$/i;
/** Small words inside a name: "Gateway of India", "Gardens by the Bay". */
const IN_NAME = /^(?:(?:of|de|del|della|di|da|du|des)(?: the| la| los)?|by the|the|la) (?=[A-ZÀ-Þ])/;
/** How many of the words from `at` on join a name to the rest of it. */
const joining = (words: string[], at: number) => (IN_NAME.exec(`${words.slice(at, at + 3).join(' ')} `)?.[0].trim().split(' ').length ?? 0);

/** The names a line ends in after its comma, nearly always a town: "Golden Temple darshan, Amritsar". */
const AFTER_COMMA = /,\s*([A-ZÀ-Þ][^\s,]*(?:[\s,]+[A-ZÀ-Þ][^\s,]*)*)$/;

/**
 * The place a stop names, for a maps search: the label before a colon ("Ubud: rice terraces"), or
 * a run of capitalised words that is more than the sentence's first word ("Arrive Denpasar" →
 * "Denpasar"; "Nusa Penida day cruise" → "Nusa Penida"). Words that say what happens there are
 * left off its ends, and a name goes out whole. A sentence whose only capital opens it ("Dealers conference at the hotel
 * ballroom", "Free morning") names no place.
 */
function placeName(place: string, label: boolean) {
  const words = place.split(/\s+/).filter(Boolean);
  const capital = (word: string) => CAPITAL.test(bare(word));
  if (label && words.length <= 4) {
    const span = trimmed(words, 0, words.length);
    if (span && words.slice(span.start, span.end).some((word) => capital(word) && !isGeneric(word))) return words.slice(span.start, span.end);
  }
  let index = 0;
  while (index < words.length) {
    if (!capital(words[index]!)) {
      index += 1;
      continue;
    }
    const from = index;
    // A run ends at its last capitalised word, or at a comma, colon or bracket after one.
    while (index < words.length && capital(words[index]!)) {
      index += 1;
      if (/[,;:)]$/.test(words[index - 1]!)) break;
      // "Hotel Yak and Yeti" is one house.
      index += joining(words, index) || (/^(?:and|&)$/.test(words[index] ?? '') && CAPITAL.test(words[index + 1] ?? '') && words.slice(from, index).some((word) => HOUSE.test(word)) ? 1 : 0);
    }
    const span = trimmed(words, from, index);
    if (span && !(span.start === 0 && span.end === 1 && !AFTER_COMMA.test(place))) return words.slice(span.start, span.end);
  }
  return null;
}

/**
 * Words for a maps search, when the place names somewhere (see `placeName`): that name as it is written, with the town after
 * it when the line ends in one ("City Palace, Udaipur"). Nothing of the trip is added: the day may be in another town.
 */
export function mapQuery(place: string, label: boolean) {
  const words = placeName(place, label);
  if (!words) return null;
  const name = words.join(' ').replace(/^["'‘“(]+/, '').replace(/["'’”,;:!?)\s.\-–—]+$/, '');
  const town = AFTER_COMMA.exec(place)?.[1] ?? '';
  return !name || !town || name.endsWith(town) ? name || null : `${name}, ${town}`;
}

/** A day's text as its stops, in the order written. */
export function dayStops(text: string, keyPrefix: string): PlanStop[] {
  const stops: PlanStop[] = [];
  for (const line of text.split('\n')) {
    for (const { clock, text: words } of lineStops(line.trim())) {
      const { label, note, place } = placeAndNote(words);
      if (!place && !note && !clock) continue;
      const shown = place || note || clock?.time || '';
      stops.push({
        end: clock?.end ?? null,
        key: `${keyPrefix}-${stops.length}`,
        mapQuery: place ? mapQuery(place, label) : null,
        minutes: clock?.minutes ?? null,
        note: place ? note : null,
        place: shown,
        stay: isStay(shown),
        time: place || note ? (clock?.time ?? null) : null,
      });
    }
  }
  return stops;
}

/** How long the day's last timed stop, written with no end, counts as happening: two hours. */
const LAST_STOP_RUNS = 120;

/** Minutes after local midnight of `now`. */
export function minuteOfDay(now: number) {
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Today's stops against the clock, in the order written. A stop with a range is done after its
 * end ("09:30–13:00" until 13:00); any other stop is done once the next timed stop written after
 * it has begun, so a stop with no time after the last timed one ("Evening beach dinner") stays
 * ahead until the day ends. The last timed stop with no end has nothing after it to end it, so it
 * runs for `LAST_STOP_RUNS` ("15:30 Hawa Mahal visit" is done at 17:30, not at midnight). A timed
 * stop that has begun and is not done is happening; the last such is "now". The next stop is the
 * first one after it, in the order written, that is not done. A day with no times cannot be read
 * against the clock: nothing is done, now or next.
 */
export function todayStates(stops: readonly PlanStop[], minutes: number) {
  const states: StopState[] = stops.map(() => 'ahead');
  if (!stops.some((stop) => stop.minutes !== null)) return { next: -1, now: -1, states };
  const begun = (stop: PlanStop | undefined) => stop !== undefined && stop.minutes !== null && stop.minutes <= minutes;
  let laterTimed: PlanStop | undefined;
  for (let index = stops.length - 1; index >= 0; index -= 1) {
    const stop = stops[index]!;
    // A range past midnight ("22:00–01:00") ends tomorrow: not done today.
    const ends = stop.end === null || stop.minutes === null ? null : stop.end > stop.minutes ? stop.end : null;
    const runsOut = laterTimed === undefined && stop.minutes !== null && minutes >= stop.minutes + LAST_STOP_RUNS;
    const done = stop.end !== null ? ends !== null && minutes >= ends : begun(laterTimed) || runsOut;
    if (done) states[index] = 'done';
    if (stop.minutes !== null) laterTimed = stop;
  }
  let now = -1;
  stops.forEach((stop, index) => {
    if (states[index] !== 'done' && begun(stop)) now = index;
  });
  if (now >= 0) states[now] = 'now';
  const next = stops.findIndex((_, index) => index > now && states[index] === 'ahead');
  if (next >= 0) states[next] = 'next';
  return { next, now, states };
}

interface Day {
  stops: PlanStop[];
  step: PlanStep;
  states: StopState[];
}

/**
 * Today's states, now and next (board pick 23). When today has nothing left, or before the trip
 * starts, the next stop is the first of the next day to come; a day with no times names none.
 * Null for a trip that is over, or a plan with no dated stops left.
 */
function pickNext(days: Day[], minutes: number) {
  const todayAt = days.findIndex((day) => day.step.state === 'current');
  let now: { day: number; stop: PlanStop } | null = null;
  if (todayAt >= 0) {
    const today = days[todayAt]!;
    const read = todayStates(today.stops, minutes);
    today.states = read.states;
    if (read.now >= 0) now = { day: todayAt, stop: today.stops[read.now]! };
    if (read.next >= 0) return { next: { day: todayAt, stop: today.stops[read.next]!, today: true }, now };
    // A day with no times names no next stop.
    if (today.stops.length > 0 && today.stops.every((stop) => stop.minutes === null)) return { next: null, now };
  }
  for (let index = Math.max(0, todayAt + 1); index < days.length; index += 1) {
    const day = days[index]!;
    if (day.step.state === 'upcoming' && day.stops.length > 0) {
      day.states[0] = 'next';
      return { next: { day: index, stop: day.stops[0]!, today: false }, now };
    }
  }
  return { next: null, now };
}

/**
 * The whole plan as list rows, now and the next stop, and where the list opens. `minutes` is the
 * time of day now; the steps' own `state` carries the date.
 */
export function dayPlan(steps: readonly PlanStep[], options: { destination: string; minutes: number; phase: TripStage['phase'] }): DayPlan {
  const days: Day[] = [];
  for (const step of steps) {
    if (!step.dayLabel) continue;
    const stops = step.stops ?? dayStops(step.text, step.key);
    days.push({ states: stops.map(() => (step.state === 'done' ? 'done' : 'ahead')), step, stops });
  }
  const { next, now } = pickNext(days, options.minutes);
  const rows: PlanRow[] = [];
  const dayRows = new Map<string, number>();
  const stopRows = new Map<PlanStop, number>();
  let day = 0;
  for (const step of steps) {
    if (!step.dayLabel) {
      if (step.text.trim()) rows.push({ key: step.key, kind: 'text', text: step.text });
      continue;
    }
    const { states, stops } = days[day]!;
    dayRows.set(step.key, rows.length);
    rows.push({ day, key: step.key, kind: 'day', step });
    const timed = stops.some((stop) => stop.minutes !== null);
    const current = step.state === 'current';
    stops.forEach((stop, index) => {
      stopRows.set(stop, rows.length);
      rows.push({ day, key: stop.key, kind: 'stop', state: states[index]!, stop, timed, today: current });
    });
    day += 1;
  }
  const dated = days.map((item) => item.step);
  // Open on today, or the next day to come; at the top when that is the first day.
  const startStep = steps[planStart(steps, options.phase)];
  const startRow = startStep ? dayRows.get(startStep.key) : undefined;
  const firstDayRow = rows.findIndex((row) => row.kind === 'day');
  const open = startRow === undefined || startRow === firstDayRow ? null : startRow;
  const found = (pick: { day: number; stop: PlanStop; today?: boolean } | null): NextStop | null => {
    const row = pick ? stopRows.get(pick.stop) : undefined;
    return pick && row !== undefined ? { row, step: days[pick.day]!.step, stop: pick.stop, today: pick.today ?? true } : null;
  };
  return { days: dated, destination: options.destination, next: found(next), now: found(now), open, rows };
}
