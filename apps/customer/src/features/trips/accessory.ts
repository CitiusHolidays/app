import type { PlanStep } from '@/features/plan/day-plan';
import { upNextWords } from '@/features/plan/up-next-words';
import type { I18n } from '@/i18n/i18n';

import { upNext } from './up-next';

/** The stop, and the time it starts ("10:15") when the plan gives it one. */
export interface TodayStop {
  place: string;
  time: string | null;
}

/**
 * Today's stop for the bar above the tabs. It is the stop that the trip page's Up next card leads
 * with, for a trip under way, with its time only from a plan with its own stops: the bar has no room
 * for the day's text, where a written time shows what it is for. Null when today has nothing to
 * name (no plan, a day with no words, the last time gone by).
 */
export function todayStop(i18n: I18n, steps: readonly PlanStep[], now: number, minutes: number): TodayStop | null {
  const choice = upNext(steps, { phase: 'ongoing' }, now);
  if (choice?.kind !== 'today') return null;
  const { day, figure, title } = upNextWords(i18n, choice, minutes);
  if (!title) return null;
  return { place: title, time: choice.step.stops && !day ? figure : null };
}
