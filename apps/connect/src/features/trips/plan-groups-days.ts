import type { StaffTripPlan } from '@citius/backend';

import { DAY_MONTH, midnightOf, parseDay } from '@/lib/dates';

import { dayPlan, dayRun, minutesUntil, withoutLeadingTime, wordsWithoutTime } from './day-plan';
import type { PlanPack, Travels } from './plan-groups-names';

/** One plan's stops today from its days, with its first time tomorrow, or else from its text. */

export interface Stop {
  /** The plan's own words name this stop. False for a time found inside a line of free text. */
  named: boolean;
  place: string;
  /** "HH:MM", or null: it keeps its place in the day and is never a next time. */
  time: string | null;
}

export interface TimedStop extends Stop {
  time: string;
}

export interface PlanDays {
  stops: readonly Stop[];
  /** The day's title. Of a day typed as text, what to say once nothing it holds is next. */
  title: string | null;
  tomorrow: TimedStop | null;
  /** Read from text, which may hold a time the app does not read: never "no times left", never tomorrow's. */
  typed?: true;
}

interface ReadOptions {
  now: number;
  pack: PlanPack;
  /** The tour manager's reporting note may stand in for a day without times. */
  useNote: boolean;
}

export const NO_STOPS = 'No timed stops today';
export const SEE_SCHEDULE = 'See Schedule';
export const SEE_TODAY = `${SEE_SCHEDULE} for today`;

export const isTimed = (stop: Stop): stop is TimedStop => stop.time !== null;

const earliest = (stops: readonly Stop[]) => stops.filter(isTimed).sort((left, right) => left.time.localeCompare(right.time))[0] ?? null;

/** Noon on the next calendar day, so a clock change overnight cannot skip or repeat a day. */
function tomorrowNoon(now: number) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12).getTime();
}

function isoDate(now: number) {
  const date = new Date(now);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

/** The plan's day for the date `now` falls on. A day with a date answers for that date only. */
function dayAt(days: NonNullable<StaffTripPlan['days']>, pack: PlanPack, now: number) {
  const { day: number } = dayPlan(pack, now);
  const date = isoDate(now);
  return days.find((day) => day.date === date) ?? days.find((day) => day.date === null && day.day === number) ?? null;
}

const placed = (day: ReturnType<typeof dayAt>): Stop[] => (day?.stops ?? []).map(({ place, time }) => ({ named: true, place, time }));

function daysOf(days: NonNullable<StaffTripPlan['days']>, { now, pack }: ReadOptions): PlanDays {
  const today = dayAt(days, pack, now);
  return { stops: placed(today), title: today?.title ?? null, tomorrow: earliest(placed(dayAt(days, pack, tomorrowNoon(now)))) };
}

/** A line of text as stops: its run of timed stops, else each time it holds, under the whole line. */
function lineStops({ note, times, title, unclear }: ReturnType<typeof dayPlan>): Stop[] {
  if (unclear) return [];
  const run = dayRun(title);
  if (run.length > 0) return run.map(({ time, what }) => ({ named: true, place: what, time }));
  return times.map((time) => ({ named: false, place: withoutLeadingTime(title ?? note ?? '', time), time }));
}

function textDays(itineraryText: string, { now, pack, useNote }: ReadOptions): PlanDays {
  const schedule = { ...pack.schedule, itineraryText };
  const noNotes = { contacts: [], reportingNotes: [] };
  const own = dayPlan({ ...pack, ...noNotes, schedule }, now);
  // Without a time of its own the day may lead with the note's, until that has passed: then it is as if there were none.
  const noted = useNote && own.times.length === 0 ? dayPlan({ ...pack, schedule }, now) : own;
  const over = noted.times.length > 0 && noted.times.every((time) => minutesUntil(time, now) === null);
  const today = own.times.length === 0 && over ? own : noted;
  const stops = lineStops(today);
  // The day's own words, unless a time in them has passed or cannot be told.
  const words = today.unclear ? wordsWithoutTime(today.title) : stops.length > 0 ? null : (today.title ?? today.note);
  return { stops, title: words ?? (itineraryText.trim() ? SEE_TODAY : NO_STOPS), tomorrow: null, typed: true };
}

export function readPlanDays(plan: Pick<StaffTripPlan, 'content' | 'days'>, options: ReadOptions): PlanDays {
  return plan.days && plan.days.length > 0 ? daysOf(plan.days, options) : textDays(plan.content, options);
}

type GroupDates = Pick<PlanPack['batches'][number], 'travelEndDate' | 'travelStartDate'>;

const dateOf = (date: string | undefined) => parseDay((date ?? '').trim())?.getTime() ?? null;

export function travelsAt(dates: GroupDates | undefined, now: number): Travels {
  const start = dateOf(dates?.travelStartDate);
  const end = dateOf(dates?.travelEndDate);
  if (start === null || end === null || end < start) return { away: null, today: true, tomorrow: true };
  const within = (time: number) => midnightOf(time) >= start && midnightOf(time) <= end;
  const today = within(now);
  const away = today ? null : midnightOf(now) < start ? `Starts ${DAY_MONTH.format(start)}` : `Ended ${DAY_MONTH.format(end)}`;
  return { away, today, tomorrow: within(tomorrowNoon(now)) };
}

/** The pack as a group's own plan counts it: "Day 1" is the group's own first day, when it is known. */
export function onGroupDates(pack: PlanPack, dates: GroupDates | undefined): PlanPack {
  if (dateOf(dates?.travelStartDate) === null) return pack;
  return { ...pack, travelEndDate: dates?.travelEndDate?.trim() || pack.travelEndDate, travelStartDate: dates!.travelStartDate!.trim() };
}
