import type { StaffTripPlan } from '@citius/backend';

import { APP_LOCALE, CLOCK_OPTIONS, DAY_MONTH } from '@/lib/dates';

import { countdownLabel, dayPlan, minutesUntil } from './day-plan';
import { isTimed, NO_STOPS, onGroupDates, type PlanDays, readPlanDays, SEE_SCHEDULE, SEE_TODAY, type Stop, type TimedStop, travelsAt } from './plan-groups-days';
import { type Group, NO_BUS_KEY, planEntries, type PlanEntry, type PlanPack, travellingGroups, TRIP_CHOICE, type Travels, type Who, whoButton, whoCount, whoNames } from './plan-groups-names';

export { namedGroups, NO_BUS_KEY, type PlanPack, TRIP_CHOICE } from './plan-groups-names';

/**
 * Whose time it is: which day plans exist, who follows each, and what is next for whom, at one
 * moment. Today, the bar above the tabs, Trip and headcount all read their words from here, so a
 * time never stands without its group's name unless it is everyone's.
 */

/** A stop as Trip and Today list it. A stop with no time has no state: nothing says it has passed. */
export interface DayStop {
  place: string;
  state: 'done' | 'next' | 'later' | null;
  time: string | null;
}

/** One button of Trip's picker, and what it opens. */
export interface PlanChoice {
  id: string;
  /** "K01 and K03", "7 coaches", "No bus". */
  label: string;
  /** "K01, K03 to K08" under the picker, when the button says only a number. */
  names: string | null;
  /** Why these lines are not a published plan; null when they are, or when the server does not say. */
  notice: string | null;
  /** The published plan to draw. Null: draw `text`. */
  plan: StaffTripPlan | null;
  /** "Plan for K01 and K03". */
  spoken: string;
  /** The plan as text, or the proposal's lines. Null when there is nothing to show. */
  text: string | null;
  /** Today's stops in the plan's order. */
  today: DayStop[];
  /** "Updated 10 Dec, 18:40. Lunch moved to 13:00." */
  updated: string | null;
}

export interface PlanPicker {
  /** Buttons in one row; past four the picker takes rows of four. */
  perRow: number;
  rows: number;
}

/** What is next for groups other than the big time's. */
export interface OtherLine {
  key: string;
  spoken: string;
  /** Null when the words stand alone ("No times left today", "from 11:15, see Schedule"). */
  time: string | null;
  who: string;
  words: string;
}

export interface TodayWords {
  /** The large line: "10:15", or "Day 3" when nothing is timed. */
  big: string;
  /** "in 34 min", "tomorrow", "of 8". */
  bigNote: string;
  /** Nothing more is timed today, so the large line takes the quiet look. */
  calm: boolean;
  /** "Later times today differ by coach." */
  footnote: string | null;
  /** "Next for K01 and K03"; null when the page is true for everyone. */
  heading: string | null;
  /** The rest of today, only while it is everyone's. The stop under the big time is left out. */
  list: DayStop[];
  /** "Today, no times left", over a finished list. */
  listCaption: string | null;
  others: OtherLine[];
  spoken: string;
  title: string;
}

/** The bar above the tabs. The time is never cut, and names never end in dots. */
export interface BarWords {
  /** The time is followed by names, which must fit whole; a place may be cut short. */
  named: boolean;
  /** After the time: "for K01 and K03", or the place when it is everyone's. Null: "Next" goes before the time. */
  rest: string | null;
  /** "for 5 coaches", when the names do not fit. `spoken` still has every name. */
  restShort: string | null;
  /** The time, whose it is and the place, without a full stop. */
  spoken: string;
  time: string;
  /** The whole title: "10:15 for K01 and K03", "10:15 Gulmarg gondola to Kongdoori", "Next 10:15". */
  title: string;
}

export interface HeadcountLine {
  spoken: string;
  text: string;
}

export interface HeadcountWords {
  /** By Travel Batch id, and `NO_BUS_KEY` for people with no bus: the line while that coach is chosen. */
  byCoach: Record<string, HeadcountLine | null>;
  /** While everyone is on screen: a name search, or a trip with no coaches. */
  everyone: HeadcountLine | null;
}

export interface PlanGroups {
  /** Null when the trip is not on today: then there is no bar, no Today words and no headcount line. */
  day: { number: number; total: number } | null;
  bar: BarWords | null;
  choices: PlanChoice[];
  headcount: HeadcountWords;
  /** Null with one plan for everyone. */
  picker: PlanPicker | null;
  today: TodayWords | null;
}

interface NextStop extends TimedStop {
  tomorrow: boolean;
}

/** A plan as its followers live it today: those who travel on the same days, and what is next for them. */
interface Reading extends PlanEntry {
  away: string | null;
  days: PlanDays | null;
  /** People with no bus follow this reading, named or not. */
  loose: boolean;
  next: NextStop | null;
}

/** Groups with the same next time and place, or the same reason for having none. */
interface NextGroup extends Who {
  away: string | null;
  next: NextStop | null;
  published: boolean;
  /** Their day is typed as text: "no times left" would be a guess. */
  typed: boolean;
}

const NO_TIMES = 'No times left today';
const NO_PLAN = 'No plan published yet';
const CLOCK = new Intl.DateTimeFormat(APP_LOCALE, CLOCK_OPTIONS);
/** Other lines shown before the rest are named together, and how many stay when they are. */
const MOST_OTHERS = 4;
const KEPT_OTHERS = 3;

const ahead = (stop: TimedStop, now: number) => minutesUntil(stop.time, now) !== null;
const inOrder = (groups: readonly Group[], order: readonly string[]) => [...groups].sort((left, right) => order.indexOf(left.id) - order.indexOf(right.id));
const orderOf = (next: NextStop) => `${next.tomorrow ? 1 : 0} ${next.time}`;

function nextOf(days: PlanDays | null, now: number, sorted: boolean): NextStop | null {
  if (!days) return null;
  const timed = days.stops.filter(isTimed).filter((stop) => ahead(stop, now));
  const today = sorted ? [...timed].sort((left, right) => left.time.localeCompare(right.time))[0] : timed[0];
  if (today) return { ...today, tomorrow: false };
  return days.tomorrow && { ...days.tomorrow, tomorrow: true };
}

/** Soonest first; those without a time come last, those without a plan after them. */
const rank = (group: NextGroup) => (group.next ? orderOf(group.next) : group.away ? '85' : group.typed ? '7' : group.published ? '8' : '9');
const byRank = (left: NextGroup, right: NextGroup) => rank(left).localeCompare(rank(right));

/** The groups by what is next, soonest first. */
function groupByNext(readings: readonly Reading[], order: readonly string[]): NextGroup[] {
  const found = new Map<string, NextGroup>();
  for (const { away, days, groups, next, noBus } of readings) {
    const key = next ? JSON.stringify([orderOf(next), next.place]) : (away ?? (days?.typed ? 'typed' : days ? 'over' : 'none'));
    const same = found.get(key);
    const together = inOrder([...(same?.groups ?? []), ...groups], order);
    found.set(key, { away: next ? null : away, groups: together, next, noBus: noBus || (same?.noBus ?? false), published: days !== null, typed: Boolean(days?.typed ?? same?.typed) });
  }
  return [...found.values()].sort(byRank);
}

/** People with no bus on a line of their own, last among equal times. */
function withNoBusApart(nexts: readonly NextGroup[]): NextGroup[] {
  const named = nexts.filter((group) => group.groups.length > 0).map((group) => ({ ...group, noBus: false }));
  const apart = nexts.filter((group) => group.noBus).map((group) => ({ ...group, groups: [] }));
  return [...named, ...apart].sort(byRank);
}

function allSame(readings: readonly Reading[], stopsOf: (days: PlanDays) => readonly Stop[]) {
  const seen = readings.map(({ days }) => JSON.stringify(days && stopsOf(days).map(({ place, time }) => [time, place])));
  return new Set(seen).size < 2;
}

function dayStops(stops: readonly Stop[], next: NextStop | null, now: number): DayStop[] {
  let marked = next === null || next.tomorrow;
  return stops.map((stop) => {
    const { place, time } = stop;
    if (!isTimed(stop)) return { place, state: null, time };
    if (!marked && time === next?.time && place === next?.place) {
      marked = true;
      return { place, state: 'next', time };
    }
    return { place, state: ahead(stop, now) ? 'later' : 'done', time };
  });
}

function countdown(time: string, now: number) {
  return countdownLabel(minutesUntil(time, now) ?? 0);
}

/** The countdown with its units in full, for a screen reader. */
function spokenCountdown(time: string, now: number) {
  const minutes = minutesUntil(time, now) ?? 0;
  if (minutes <= 0) return 'now';
  const part = (count: number, unit: string) => (count > 0 ? [`${count} ${unit}${count === 1 ? '' : 's'}`] : []);
  return `in ${[...part(Math.floor(minutes / 60), 'hour'), ...part(minutes % 60, 'minute')].join(' ')}`;
}

/** The proposal's own lines. The server may put a group's published plan in their place: never for the others. */
function proposalText({ plans = [], schedule }: PlanPack) {
  const lines = schedule.itineraryText.trim();
  return lines && !plans.some((plan) => plan.content.trim() === lines) ? schedule.itineraryText : null;
}

function choiceOf(reading: PlanEntry & Pick<Reading, 'days' | 'next'>, pack: PlanPack, alone: boolean, now: number): PlanChoice {
  const { days, groups, id, next, plan } = reading;
  const proposal = proposalText(pack);
  const code = pack.schedule.proposalCode.trim();
  const missing = alone ? 'Operations has not published the day plan yet.' : `Operations has not published a plan for ${whoPicked(reading)} yet.`;
  const from = `These lines are from the proposal${code ? `, ${code},` : ''} and may change.`;
  const change = plan?.changeNote?.trim();
  return {
    id,
    label: whoButton(reading),
    names: groups.length > 2 ? whoNames(reading) : null,
    notice: plan || !pack.plans ? null : proposal ? `${missing} ${from}` : missing,
    plan,
    spoken: `Plan for ${whoNames(reading) || 'everyone'}`,
    text: plan ? plan.content : proposal,
    today: days ? dayStops(days.stops, next, now) : [],
    updated: plan ? `Updated ${DAY_MONTH.format(plan.updatedAt)}, ${CLOCK.format(plan.updatedAt)}.${change ? ` ${change}` : ''}` : null,
  };
}

/** Inside a sentence: "K01 and K03", "7 coaches", "people with no bus". */
const whoPicked = (who: Who) => (who.groups.length > 2 ? whoCount(who) : whoNames(who));

function otherLine(group: NextGroup): OtherLine {
  const names = whoNames(group);
  const who = group.groups.length === 0 ? 'With no bus' : names;
  const key = group.groups[0]?.id ?? NO_BUS_KEY;
  if (!group.next) {
    const words = group.away ?? (group.typed ? SEE_SCHEDULE : group.published ? NO_TIMES : NO_PLAN);
    return { key, spoken: `${who}: ${words}`, time: null, who, words };
  }
  const { place, time, tomorrow } = group.next;
  return {
    key,
    spoken: `${who}: ${time}${tomorrow ? ' tomorrow' : ''}, ${place}`,
    time,
    who,
    words: tomorrow ? `Tomorrow · ${place}` : place,
  };
}

/** The lines past the first few as one, by name: "K05 to K08", "from 11:15, see Schedule". */
function restLine(rest: readonly NextGroup[], order: readonly string[]): OtherLine[] {
  const first = rest[0]?.next;
  if (!first) return [];
  const groups = inOrder(rest.flatMap((group) => group.groups), order);
  const noBus = rest.some((group) => group.noBus);
  const twoDays = new Set(rest.map((group) => group.next?.tomorrow)).size > 1;
  const words = `${twoDays ? 'today or tomorrow' : `from ${first.time}${first.tomorrow ? ' tomorrow' : ''}`}, see Schedule`;
  const who = groups.length === 0 ? 'With no bus' : whoNames({ groups, noBus });
  return [{ key: 'rest', spoken: `${who}: ${words}`, time: null, who, words }];
}

function otherLines(lines: readonly NextGroup[], order: readonly string[]): OtherLine[] {
  const timed = lines.filter((line) => line.next);
  const kept = lines.length > MOST_OTHERS ? KEPT_OTHERS : timed.length;
  return [...timed.slice(0, kept).map(otherLine), ...restLine(timed.slice(kept), order), ...lines.filter((line) => !line.next).map(otherLine)];
}

interface Moment {
  day: { number: number; total: number };
  nexts: NextGroup[];
  now: number;
  order: readonly string[];
  readings: Reading[];
  /** The normal page is true for everyone: today's list and the next time are the same for all. */
  shared: boolean;
}

function sharedTitle(readings: readonly Reading[]) {
  const titles = new Set(readings.map(({ days }) => days?.title?.trim() ?? ''));
  return titles.size === 1 ? [...titles][0]! : '';
}

/** A day with no times, in its own words: its title, else its first stop, which then leaves the list. */
function untimedWords(readings: readonly Reading[], list: readonly Stop[]) {
  const title = sharedTitle(readings);
  if (title) return { rest: list, title };
  return { rest: list.slice(1), title: list[0]?.place ?? NO_STOPS };
}

function todayWords({ day, nexts, now, order, readings, shared }: Moment): TodayWords {
  const everyone = nexts.length === 1;
  const lines = everyone ? nexts : withNoBusApart(nexts);
  const next = lines[0]?.next ?? null;
  const days = readings[0]?.days ?? null;
  const sameList = allSame(readings, ({ stops }) => stops);
  const list = sameList && days ? days.stops.filter((stop) => stop.named) : [];
  const hadTimes = readings.some((reading) => reading.days?.stops.some(isTimed));
  const later = (from: PlanDays) => from.stops.filter((stop) => isTimed(stop) && ahead(stop, now));
  const heading = shared || !next ? null : `Next for ${everyone ? 'everyone' : whoNames(lines[0]!)}`;
  const big = next ? next.time : `Day ${day.number}`;
  const bigNote = !next ? `of ${day.total}` : next.tomorrow ? 'tomorrow' : countdown(next.time, now);
  const away = everyone ? nexts[0]!.away : null;
  // With a day typed as text among them: the words they share, never that no time is left.
  const typed = nexts.some((group) => group.typed);
  const words = next?.place ?? away ?? (typed ? (everyone && sharedTitle(readings)) || SEE_TODAY : null);
  const untimed = words !== null || !everyone || hadTimes || !sameList ? null : untimedWords(readings, list);
  const title = words ?? untimed?.title ?? NO_TIMES;
  const others = everyone ? [] : otherLines(next ? lines.slice(1) : lines, order);
  const spokenNote = next && !next.tomorrow ? `, ${spokenCountdown(next.time, now)}` : ` ${bigNote}`;
  return {
    big,
    bigNote,
    calm: !next || next.tomorrow,
    footnote: everyone && next && !allSame(readings, later) ? 'Later times today differ by coach.' : null,
    heading,
    list: dayStops(untimed?.rest ?? list, next, now).filter((stop) => stop.state !== 'next'),
    listCaption: !typed && list.some(isTimed) && !list.some((stop) => isTimed(stop) && ahead(stop, now)) ? 'Today, no times left' : null,
    others,
    spoken: `${heading ? `${heading}: ` : next ? 'Next: ' : ''}${big}${spokenNote}. ${title}`,
    title,
  };
}

/** Everyone whose next time is the soonest one, whatever the place. */
function soonest(nexts: readonly NextGroup[], order: readonly string[]) {
  const next = nexts[0]?.next;
  if (!next) return null;
  const same = nexts.filter((group) => group.next && orderOf(group.next) === orderOf(next));
  const who = {
    groups: inOrder(same.flatMap((group) => group.groups), order),
    noBus: same.some((group) => group.noBus),
  };
  return { everyone: same.length === nexts.length, next, same, who };
}

function barWords({ nexts, order, shared }: Moment): BarWords | null {
  const soon = soonest(nexts, order);
  if (!soon || soon.next.tomorrow) return null;
  const { everyone, next, same, who } = soon;
  const { named, place, time } = next;
  if (shared) return { named: false, rest: named ? place : null, restShort: null, spoken: named ? `${time}, ${place}` : `Next ${time}`, time, title: named ? `${time} ${place}` : `Next ${time}` };
  const whose = `for ${everyone ? 'everyone' : whoNames(who)}`;
  const places = same.length > 1 ? same.map((group) => `${group.next!.place} for ${whoNames(group)}`).join(', ') : place;
  return { named: true, rest: whose, restShort: everyone ? null : `for ${whoCount(who)}`, spoken: `${time} ${whose}, ${places}`, time, title: `${time} ${whose}` };
}

/** One coach's own line, "K02 next 11:00, in 1 h 19". `name` is null for people with no bus. */
function coachLine(name: string | null, { away, days, next }: Reading, now: number): HeadcountLine | null {
  if (!next && !away && days?.typed) return null;
  const who = name ?? 'people with no bus';
  if (!next) {
    const text = away ? `${name} ${away.charAt(0).toLowerCase()}${away.slice(1)}` : days ? `No times left for ${who}` : `No plan published for ${who}`;
    return { spoken: text, text };
  }
  const lead = name ? `${name} next ${next.time}` : `With no bus, next ${next.time}`;
  return next.tomorrow
    ? { spoken: `${lead} tomorrow`, text: `${lead} tomorrow` }
    : { spoken: `${lead}, ${spokenCountdown(next.time, now)}`, text: `${lead}, ${countdown(next.time, now)}` };
}

function headcountWords({ nexts, now, order, readings }: Moment, who: Who): HeadcountWords {
  const soon = soonest(nexts, order);
  const coaches: [string, string | null][] = [...who.groups.map((group): [string, string] => [group.id, group.name]), ...(who.noBus ? [[NO_BUS_KEY, null] as [string, null]] : [])];
  if (nexts.length === 1 || soon?.everyone) {
    const time = soon?.next.time;
    const line = !soon || !time ? null : soon.next.tomorrow
      ? { spoken: `Next ${time} tomorrow`, text: `Next ${time} tomorrow` }
      : { spoken: `Next ${time}, ${spokenCountdown(time, now)}`, text: `Next ${time}, ${countdown(time, now)}` };
    return { byCoach: Object.fromEntries(coaches.map(([id]) => [id, line])), everyone: line };
  }
  const everyone = soon ? `${soon.next.time}${soon.next.tomorrow ? ' tomorrow' : ''} for ${whoNames(soon.who)}` : nexts.some((group) => group.typed) ? null : NO_TIMES;
  const readingOf = (id: string) => readings.find((reading) => (id === NO_BUS_KEY ? reading.loose : reading.groups.some((group) => group.id === id)))!;
  return {
    byCoach: Object.fromEntries(coaches.map(([id, name]) => [id, coachLine(name, readingOf(id), now)])),
    everyone: everyone === null ? null : { spoken: soon ? `Next ${everyone}` : everyone, text: everyone },
  };
}

/**
 * An entry's followers by the days they travel. People with no bus have no dates of their own, so
 * they need naming as soon as nobody they are counted with travels both days.
 */
function byTravel(entry: PlanEntry, pack: PlanPack, who: Who, now: number) {
  const parts = new Map<string, Who & { loose: boolean; travels: Travels }>();
  const add = (travels: Travels, groups: readonly Group[], loose: boolean) => {
    const key = JSON.stringify([travels.away, travels.today, travels.tomorrow]);
    const same = parts.get(key);
    const together = [...(same?.groups ?? []), ...groups];
    parts.set(key, { groups: together, loose, noBus: loose && together.length === 0 && who.groups.length > 0, travels });
  };
  const datesById = new Map(pack.batches.map((batch) => [batch.id, batch]));
  for (const group of entry.groups) add(travelsAt(datesById.get(group.id), now), [group], false);
  const looseHere = entry.id === TRIP_CHOICE && who.noBus;
  if (looseHere || entry.groups.length === 0) add(travelsAt(undefined, now), [], looseHere);
  return [...parts.values()];
}

function readEntry(entry: PlanEntry, days: PlanDays | null, options: { now: number; pack: PlanPack; sorted: boolean; who: Who }): Reading[] {
  const { now, pack, sorted, who } = options;
  return byTravel(entry, pack, who, now).map(({ travels, ...part }) => {
    const lived = days && { ...days, stops: travels.today ? days.stops : [], tomorrow: travels.tomorrow ? days.tomorrow : null };
    return { ...entry, ...part, away: travels.away, days: lived, next: nextOf(lived, now, sorted) };
  });
}

/** Everything the screens say about whose time it is at `now`, in the phone's own time zone. */
export function planGroups(pack: PlanPack, now: number): PlanGroups {
  const who = travellingGroups(pack);
  const entries = planEntries(pack, who);
  const alone = entries.length === 1;
  const position = dayPlan(pack, now);
  const day = position.day !== null && position.totalDays !== null ? { number: position.day, total: position.totalDays } : null;
  const sorted = pack.plans !== undefined;
  const read = entries.map((entry) => {
    // With no plan for anyone, the proposal's text is read as the day, as it is without `plans`.
    const source = entry.plan ?? (alone ? { content: proposalText(pack) ?? '' } : null);
    const counted = entry.id === TRIP_CHOICE ? pack : onGroupDates(pack, pack.batches.find((batch) => batch.id === entry.id));
    const days = source && day ? readPlanDays(source, { now, pack: counted, useNote: alone }) : null;
    return { days, entry, readings: readEntry(entry, days, { now, pack, sorted, who }) };
  });
  const readings = read.flatMap((plan) => plan.readings);
  // Trip shows the whole plan, also to those who do not travel today; only a real next time is marked.
  const choices = read.map((plan) => choiceOf({ ...plan.entry, days: plan.days, next: plan.readings.find((reading) => reading.next && !reading.next.tomorrow)?.next ?? null }, pack, alone, now));
  const picker = alone ? null : { perRow: Math.min(choices.length, 4), rows: Math.ceil(choices.length / 4) };
  if (!day) return { bar: null, choices, day, headcount: { byCoach: {}, everyone: null }, picker, today: null };
  const order = who.groups.map((group) => group.id);
  const nexts = groupByNext(readings, order);
  const shared = readings.length === 1 || (nexts.length === 1 && nexts[0]!.next !== null && allSame(readings, ({ stops }) => stops));
  const moment = { day, nexts, now, order, readings, shared };
  return { bar: barWords(moment), choices, day, headcount: headcountWords(moment, who), picker, today: todayWords(moment) };
}

/** The choice Trip shows: the last one picked while it is still offered, else the first. */
export function openChoice(choices: readonly PlanChoice[], lastId: string | null) {
  return choices.find((choice) => choice.id === lastId) ?? choices[0] ?? null;
}
