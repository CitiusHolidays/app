import type { I18n } from '@/i18n/i18n';

import { dayAndDate, upNextText } from '@/features/trips/card-text';
import { dayNumber } from '@/features/trips/model';
import { stepTitle, type UpNext } from '@/features/trips/up-next';

import { type PlanStep, type PlanStop, todayStates } from './day-plan';
import { stopLine } from './plan-schedule';

/** Which of the day's stops the card leads with. */
export interface LeadStop {
  /** The stop, or null when the day itself leads. */
  stop: PlanStop | null;
  /** It is happening. */
  now: boolean;
  /** The first stop after it that is still to come. */
  following: PlanStop | null;
  /** The day had times and they have all gone by. */
  over: boolean;
}

/**
 * The stop the card leads with. Today, it is the one happening now while its written end has not
 * passed, or when nothing timed is written after it, so where to meet stays up; a stop with only a
 * start gives way to the next as it begins. Then the next one, and once the last time has passed,
 * the day itself. On a day to come (`minutes` null) it is the first. A day with no times cannot be
 * read against the clock, so the day leads.
 */
export function leadStop(stops: readonly PlanStop[], minutes: number | null): LeadStop {
  const day = { following: null, now: false, over: false, stop: null };
  if (!stops.some((stop) => stop.minutes !== null)) return day;
  if (minutes === null) return { ...day, following: stops[1] ?? null, stop: stops[0]! };
  const { next, states } = todayStates(stops, minutes);
  const begun = (stop: PlanStop) => stop.minutes !== null && stop.minutes <= minutes;
  const lastTimed = stops.findLastIndex((stop) => stop.minutes !== null);
  const on = stops.findLastIndex((stop, index) => begun(stop) && states[index] !== 'done' && (stop.end !== null || index === lastTimed));
  const lead = on >= 0 ? on : next;
  if (lead < 0) return { ...day, over: true };
  const following = stops.find((stop, index) => index > lead && states[index] !== 'done' && !begun(stop)) ?? null;
  return { ...day, following, now: on >= 0, stop: stops[lead]! };
}

export type UpNextWords = Pick<ReturnType<typeof upNextText>, 'after' | 'figure' | 'figureNote' | 'label' | 'meta' | 'rest' | 'title'> & {
  /** The figure is a day ("Day 3"), not a time. */
  day: boolean;
  /** "Meeting point: Hotel lobby" */
  meeting: string | null;
};

/** "Meeting point: Hotel lobby", or null. */
export function meetingLine(i18n: I18n, stop: Pick<PlanStop, 'meetingPoint'> | null) {
  return stop?.meetingPoint ? i18n.t('plan.meetingPoint', { place: stop.meetingPoint }) : null;
}

/**
 * The words on the up-next card. A plan read out of its text keeps `upNextText`; a plan with its
 * own days leads with one stop: its start as the figure, then where to meet and the office's note.
 */
export function upNextWords(i18n: I18n, choice: UpNext<PlanStep>, minutes: number): UpNextWords {
  const plain = upNextText(i18n, choice);
  const { step } = choice;
  const dayName = i18n.t('plan.day', { day: dayNumber(step.dayLabel) ?? '' });
  if (!step.stops) return { ...plain, day: plain.figure === dayName, meeting: null };
  const { following, now, over, stop } = leadStop(step.stops, plain.today ? minutes : null);
  // Both times here are starts: the whole plan has the ends.
  const starts = (time: string | null) => time?.split('–')[0] ?? null;
  const after = following ? i18n.t('trip.after', { text: stopLine({ place: following.place, time: starts(following.time) }) }) : plain.after;
  const time = starts(stop?.time ?? null);
  const note = { meeting: meetingLine(i18n, stop), rest: stop?.note ?? null };
  if (stop && time) {
    return {
      ...note,
      after,
      day: false,
      figure: time,
      figureNote: plain.today ? (now ? null : i18n.t('trip.todayNote')) : plain.when,
      label: now ? i18n.t('plan.now') : plain.label,
      meta: dayAndDate(i18n, step) || null,
      title: stop.place,
    };
  }
  const base = { after, day: true, figure: dayName, figureNote: plain.weekday, label: plain.label, meta: plain.when };
  // A stop with no time of its own, after or between the day's timed ones.
  if (stop) return { ...base, ...note, title: stop.place };
  // The day itself: once its times have gone by, its stops are not listed as if still to come.
  const [first] = step.stops;
  const title = step.title ?? (over ? null : first ? stepTitle(step) : null);
  return { ...base, meeting: null, rest: over ? null : plain.rest, title };
}
