import type { TripSummary } from '@citius/backend/customer';
import type { ScheduleStep } from '@citius/core/src/schedule';

import type { I18n } from '@/i18n/i18n';

import { firstClock } from '@/features/plan/day-plan';

import { timingText } from './labels';
import { dayNumber, tripStage } from './model';
import { stepTitle, type UpNext } from './up-next';

/** The traveller's own facts on a trip: their name, group and children. */
export function partyChips(i18n: I18n, trip: TripSummary) {
  return [
    trip.travellerName ? i18n.t('trip.you', { name: trip.travellerName }) : null,
    trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null,
    trip.minorCount > 0 ? i18n.tn('journeys.withChildren', trip.minorCount) : null,
  ].filter((item): item is string => Boolean(item));
}

/** The trip's timing, and its words, by the phone's calendar day. */
export function tripTimingText(i18n: I18n, trip: TripSummary, now: number) {
  const stage = tripStage(trip, now);
  return { live: stage.phase === 'ongoing', stage, text: timingText(i18n, stage.timing) };
}

/** A day's name: "Day 3", or the plan's own label when it has no number. */
function dayName(i18n: I18n, step: Pick<ScheduleStep, 'dayLabel'>) {
  const day = dayNumber(step.dayLabel);
  return day ? i18n.t('plan.day', { day }) : (step.dayLabel ?? '');
}

/** Lines of a day as one: each its own place or thing, with a dot between them ("Senso-ji · Shibuya"). One line stays as written. */
function linesText(lines: readonly string[]) {
  const written = lines.map((line) => line.trim()).filter(Boolean);
  return (written.length > 1 ? written.map((line) => line.replace(/(?<!\.)\.$/, '')).join(' · ') : written[0]) ?? null;
}

/**
 * The words on the up-next card: its label, the day as the figure with its date ("Mon, 7 Dec"),
 * the day's first line, how far away it is ("In 12 days"; nothing for today), the rest of the
 * day, and the day after it. The date is said once, beside the figure.
 */
export function upNextText(i18n: I18n, choice: UpNext) {
  const { step } = choice;
  const today = choice.kind === 'today';
  const [, ...rest] = step.text.split('\n');
  const when = choice.kind === 'next' ? (choice.daysAway === 1 ? i18n.t('trip.tomorrow') : i18n.tn('trip.inDays', choice.daysAway)) : null;
  const next = choice.kind === 'today' ? choice.next : null;
  const weekday = step.date ? i18n.weekday(step.date) : null;
  // The hero is the title's own time when it has one (Direction A: "11:00"), the day otherwise.
  const clock = firstClock(step.text);
  return {
    after: next ? i18n.t('trip.after', { text: [dayName(i18n, next), stepTitle(next)].filter(Boolean).join(': ') }) : null,
    figure: clock ?? dayName(i18n, step),
    // Beside the figure: when a time is ("09:30 tomorrow"; the label says today), or a day's date.
    figureNote: clock ? when : weekday,
    label: i18n.t(today ? 'trip.today' : 'trip.upNext'),
    // Under the title: the day and its date under a time, or how far away a day is.
    meta: clock ? dayAndDate(i18n, step) || null : when,
    rest: linesText(rest),
    title: stepTitle(step) || null,
    today,
    weekday,
    when,
  };
}

/**
 * A day with its date, "Day 3 · Mon, 7 Dec": the small line over a day card in the plan pager and
 * the heading of a day in the full plan. The weekday format already carries the date, so it is
 * said once.
 */
export function dayAndDate(i18n: I18n, step: Pick<ScheduleStep, 'date' | 'dayLabel'>) {
  const day = dayNumber(step.dayLabel);
  return [day ? i18n.t('plan.day', { day }) : null, step.date ? i18n.weekday(step.date) : null].filter(Boolean).join(' · ');
}
