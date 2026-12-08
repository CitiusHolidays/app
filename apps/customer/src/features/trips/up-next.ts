import type { ScheduleStep } from '@citius/core/src/schedule';

import type { TripStage } from './model';

/**
 * The one moment the trip screen leads with (board pick 23, "Up next"):
 * - `today`: the trip is under way and the plan has today; `next` is the day after it, if any.
 * - `next`: the next dated day still to come (the first day of a trip not started yet), and how
 *   many calendar days away it is.
 * Null for a finished trip, or a plan with no dated days left: nothing is invented.
 */
export type UpNext =
  | { kind: 'today'; next: ScheduleStep | null; step: ScheduleStep }
  | { daysAway: number; kind: 'next'; step: ScheduleStep };

function todayStart(now: number) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function upNext(steps: readonly ScheduleStep[], stage: Pick<TripStage, 'phase'>, now: number): UpNext | null {
  if (stage.phase === 'past') return null;
  const dated = steps.filter((step) => step.date !== null && step.dayLabel !== null);
  const today = dated.findIndex((step) => step.state === 'current');
  if (today >= 0) {
    return { kind: 'today', next: dated.slice(today + 1).find((step) => step.state === 'upcoming') ?? null, step: dated[today]! };
  }
  const next = dated.find((step) => step.state === 'upcoming');
  if (!next || next.date === null) return null;
  return { daysAway: Math.round((next.date - todayStart(now)) / 86_400_000), kind: 'next', step: next };
}

/** The step's first line, as a title ("Gulmarg gondola" from "Gulmarg gondola\nLunch at…"). */
export function stepTitle(step: Pick<ScheduleStep, 'text'>) {
  const [first = ''] = step.text.split('\n');
  return first.replace(/[.;]\s*$/, '').trim();
}

/**
 * Where the day plan opens: `start` is today's step, or the next one to come (the pager opens on
 * it), and `preview` the three days the list shows from there. A finished trip shows its first
 * three days, from the start.
 */
export function planWindow<Step extends Pick<ScheduleStep, 'state'>>(steps: readonly Step[], phase: TripStage['phase']) {
  const open = steps.findIndex((step) => step.state === 'current' || step.state === 'upcoming');
  const start = phase === 'past' || open < 0 ? 0 : open;
  return { preview: steps.slice(start, start + 3), start };
}
