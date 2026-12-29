import { type ScheduleStep, tripSchedule } from '@citius/core/src/schedule';

import { DAY_MONTH, midnightOf, parseDay, WEEKDAY_DATE } from '@/lib/dates';

import { dayPlan, dayRun, minutesUntil, typedDays } from './day-plan';
import type { DayStop, PlanChoice } from './plan-groups';
import { onGroupDates } from './plan-groups-days';
import { type PlanPack, TRIP_CHOICE } from './plan-groups-names';

/** One day plan as Trip's Schedule draws it: its days, and the list's rows for them. */

export interface DayPlanStop {
  /** What to bring and where to meet, a line each. */
  details: string[];
  endTime: string | null;
  key: string;
  place: string;
  /** Null when nothing says whether it has passed: another day, or no time. */
  state: DayStop['state'];
  /** "HH:MM", or null: the time column stays empty. */
  time: string | null;
}

export interface DayPlanDay {
  date: number | null;
  /** The same in every plan, so choosing another plan keeps the day in view. */
  key: string;
  /** "Day 3"; null for a line of text that names no day. */
  label: string | null;
  state: ScheduleStep['state'];
  stops: DayPlanStop[];
  /** The day in the plan's own words, when it is not a list of stops. */
  text: string | null;
  title: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whose dates a plan's days are counted from, and which of those days today is. */
interface Calendar {
  now: number;
  /** Today's day of the plan, from 1; null while the trip, or the plan's own group, is not travelling. */
  number: number | null;
  pack: PlanPack;
}

/** A group's own plan starts on the group's first day; the trip's plan starts on the trip's. */
function calendarOf(choice: PlanChoice | null, trip: PlanPack, now: number): Calendar {
  const own = choice && choice.id !== TRIP_CHOICE;
  const pack = own ? onGroupDates(trip, trip.batches.find((batch) => batch.id === choice.id)) : trip;
  if (dayPlan(trip, now).day !== null) return { now, number: dayPlan(pack, now).day, pack };
  // Without a last day the rules say nothing about today, but the first day still tells which day it is.
  const start = parseDay(pack.travelStartDate.trim());
  const endless = start !== null && parseDay(pack.travelEndDate.trim()) === null;
  return { now, number: endless ? Math.round((midnightOf(now) - start.getTime()) / DAY_MS) + 1 : null, pack };
}

/** A day's date from its number: day 1 is the first. */
function countedDate(day: number, { pack }: Calendar) {
  const start = parseDay(pack.travelStartDate.trim());
  return start ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + day - 1).getTime() : null;
}

/** The days a line of the plan answers for, and the date it was given, if any. */
interface Named {
  from: number;
  to: number;
  written: number | null;
}

/** Which days are today, as the plan rules choose: one with today's date, else by its number. */
function isToday(days: readonly (Named | null)[], { now, number }: Calendar) {
  const today = midnightOf(now);
  const dated = days.some((day) => day?.written === today);
  return (day: Named | null) => day !== null && (dated ? day.written === today : day.written === null && number !== null && day.from <= number && number <= day.to);
}

/** A day that is not today although its date is (after a group's last day) is neither gone nor to come. */
function stateOf(date: number | null, current: boolean, { now }: Calendar): DayPlanDay['state'] {
  if (current) return 'current';
  const today = midnightOf(now);
  if (date === null || date === today) return 'undated';
  return date < today ? 'done' : 'upcoming';
}

const meetAt = (point: string | null) => (point?.trim() ? `Meet at ${point.trim()}` : null);
const lines = (...parts: (string | null)[]) => parts.flatMap((part) => (part?.trim() ? [part.trim()] : []));

/**
 * Today's stops with what has passed and what is next, as the plan rules read them: each found by its
 * time and place, never by its position. A stop the rules did not read (the proposal's lines, for a
 * group with no plan) is held against the clock alone, and is never called next.
 */
function withStates(day: DayPlanDay, today: readonly DayStop[], now: number): DayPlanDay {
  if (day.state !== 'current') return day;
  const left = [...today];
  const stops = day.stops.map((stop) => {
    const at = left.findIndex(({ place, time }) => time === stop.time && place === stop.place);
    if (at >= 0) return { ...stop, state: left.splice(at, 1)[0]!.state };
    if (stop.time === null) return stop;
    return { ...stop, state: minutesUntil(stop.time, now) === null ? ('done' as const) : ('later' as const) };
  });
  return { ...day, stops };
}

type PublishedDay = NonNullable<NonNullable<PlanChoice['plan']>['days']>[number];

function publishedDays(days: readonly PublishedDay[], calendar: Calendar): DayPlanDay[] {
  const named = days.map((day): Named => ({ from: day.day, to: day.day, written: day.date ? (parseDay(day.date)?.getTime() ?? null) : null }));
  const current = isToday(named, calendar);
  return days.map((day, index) => {
    const date = named[index]!.written ?? countedDate(day.day, calendar);
    return {
      date,
      key: `day-${day.day}`,
      label: `Day ${day.day}`,
      state: stateOf(date, current(named[index]!), calendar),
      stops: day.stops.map((stop) => ({
        details: lines(stop.note, meetAt(stop.meetingPoint)),
        endTime: stop.endTime,
        key: stop.id,
        place: stop.place,
        state: null,
        time: stop.time,
      })),
      text: null,
      title: day.title?.trim() || null,
    };
  });
}

/** "Day 2–3" as numbers, with the line's own date where it is not the one its number gives. */
function namedBy({ date, dayLabel }: ScheduleStep, calendar: Calendar): Named | null {
  const numbers = (dayLabel?.match(/\d+/g) ?? []).map(Number);
  const from = numbers[0];
  if (from === undefined) return null;
  return { from, to: numbers[1] ?? from, written: date === countedDate(from, calendar) ? null : date };
}

/** The programme's lines: each its run of timed stops, or else its words as they are, all of them when it is unclear. */
function writtenDays(steps: readonly ScheduleStep[], itineraryText: string, calendar: Calendar): DayPlanDay[] {
  const typed = typedDays(itineraryText);
  let opened = 0;
  const named = steps.map((step) => namedBy(step, calendar));
  const current = isToday(named, calendar);
  return steps.map(({ date, dayLabel, text }, index) => {
    const day = named[index]!;
    const asTyped = dayLabel ? typed[opened++] : undefined;
    const run = asTyped?.unclear ? [] : dayRun(text);
    return {
      date,
      key: day ? `day-${day.from}` : `line-${index}`,
      label: dayLabel,
      state: stateOf(date, current(day), calendar),
      stops: run.map(({ time, what }, at) => ({ details: [], endTime: null, key: `${at}-${time}`, place: what, state: null, time })),
      text: asTyped?.unclear ? asTyped.text : run.length > 0 ? null : text.trim() || null,
      title: null,
    };
  });
}

/** Keys stay apart when a programme names the same day twice. */
function withOwnKeys(days: readonly DayPlanDay[]): DayPlanDay[] {
  const seen = new Map<string, number>();
  return days.map((day) => {
    const uses = seen.get(day.key) ?? 0;
    seen.set(day.key, uses + 1);
    return uses > 0 ? { ...day, key: `${day.key}-${uses + 1}` } : day;
  });
}

/** The choice's days, and the words that stand over days counted from the travel dates alone. */
export function planDays(choice: PlanChoice | null, trip: PlanPack, now: number): { days: DayPlanDay[]; summary: string | null } {
  const calendar = calendarOf(choice, trip, now);
  const drawn = (days: readonly DayPlanDay[]) => withOwnKeys(days).map((day) => withStates(day, choice?.today ?? [], now));
  const published = choice?.plan?.days ?? [];
  if (published.length > 0) return { days: drawn(publishedDays(published, calendar)), summary: null };
  const { travelEndDate, travelStartDate } = calendar.pack;
  const { steps, summary } = tripSchedule(choice?.text ?? '', travelStartDate, travelEndDate, now);
  return { days: drawn(writtenDays(steps, choice?.text ?? '', calendar)), summary };
}

const titleOf = (day: DayPlanDay) => day.title ?? day.text ?? day.stops.map((stop) => stop.place).join(', ');

/** "Day 4 · Sat 12 Dec · from 08:00", and the day's words. `folded` says when its first time is. */
export function dayWords(day: DayPlanDay, folded: boolean) {
  const from = folded ? day.stops.find((stop) => stop.time !== null)?.time : null;
  return {
    line: [day.label, day.date === null ? null : WEEKDAY_DATE.format(day.date), from ? `from ${from}` : null].filter(Boolean).join(' · '),
    // Open, a day without a title of its own is its list of stops.
    title: folded || day.title || day.text ? titleOf(day) : '',
  };
}

/** The days gone by, as one: "Days 1 and 2 · 9 to 10 Dec", "Arrive in Srinagar, Old city". */
export function pastWords(days: readonly DayPlanDay[]) {
  const numbers = days.flatMap((day) => (day.label ?? '').match(/\d+/g) ?? []);
  const from = numbers[0];
  const to = numbers.at(-1);
  const first = days[0]?.date ?? null;
  const last = days.at(-1)?.date ?? null;
  const [start, end] = [first, last].map((date) => (date === null ? null : DAY_MONTH.format(date)));
  const month = (text: string) => text.split(' ')[1];
  const dates = !start || !end ? null : start === end ? start : `${month(start) === month(end) ? start.split(' ')[0] : start} to ${end}`;
  return {
    line: [`Days ${from} ${Number(to) - Number(from) === 1 ? 'and' : 'to'} ${to}`, dates].filter(Boolean).join(' · '),
    title: days.map((day) => titleOf(day).replace(/[.\s]+$/, '')).filter(Boolean).join(', '),
  };
}

export type PlanItem =
  | { key: string; kind: 'planTitle'; notes: string[]; title: string }
  | { key: string; kind: 'planNotes'; notes: string[] }
  | { key: string; kind: 'planSummary'; text: string }
  | { key: string; kind: 'planPast'; line: string; open: boolean; title: string }
  | { day: DayPlanDay; key: string; kind: 'planToday' }
  | { day: DayPlanDay; key: string; kind: 'planDay'; open: boolean }
  | { key: string; kind: 'planEmpty' }
  | { code: string; key: string; kind: 'planSource' };

export const PAST_KEY = 'past';

export interface PlanView {
  choice: PlanChoice | null;
  /** Today's day of the trip, or null when it is not on. */
  day: { number: number; total: number } | null;
  /** The days opened by hand, and `PAST_KEY`. */
  open: ReadonlySet<string>;
  /** The title and a picker stand over the rows. */
  picker: boolean;
}

export const PLAN_TITLE = 'Day-by-day plan';

/**
 * The plan as rows: its title, what changed, then its days. With a picker the title stands over the
 * rows, and the first says whose plan it is. Today is open; days gone by share one quiet row while
 * there are days still to come.
 */
export function planItems({ choice, day, open, picker }: PlanView, pack: PlanPack, now: number): PlanItem[] {
  const { days, summary } = planDays(choice, pack, now);
  const notes = lines(picker ? (choice?.names ?? null) : null, choice?.notice ?? null, choice?.updated ?? null);
  const items: PlanItem[] = [];
  if (!picker) {
    // With no published plan for anyone, the day itself is the most that is certain.
    items.push({ key: 'title', kind: 'planTitle', notes, title: choice?.notice && day ? `Day ${day.number} of ${day.total}` : PLAN_TITLE });
  } else if (notes.length > 0) {
    items.push({ key: 'notes', kind: 'planNotes', notes });
  }
  if (summary) items.push({ key: 'summary', kind: 'planSummary', text: summary });
  if (days.length === 0) items.push({ key: 'empty', kind: 'planEmpty' });

  const past = days.filter((each) => each.state === 'done');
  const folds = past.length > 1 && past.length < days.length;
  const row = (each: DayPlanDay): PlanItem => (each.state === 'current' ? { day: each, key: each.key, kind: 'planToday' } : { day: each, key: each.key, kind: 'planDay', open: open.has(each.key) });
  if (folds) {
    const opened = open.has(PAST_KEY);
    items.push({ key: PAST_KEY, kind: 'planPast', open: opened, ...pastWords(past) });
    if (opened) items.push(...past.map(row));
  }
  items.push(...days.filter((each) => !folds || each.state !== 'done').map(row));

  const code = pack.schedule.proposalCode.trim();
  // The notice already names the proposal; a published plan is not from it.
  if (code && !choice?.plan && !choice?.notice) items.push({ code, key: 'source', kind: 'planSource' });
  return items;
}
