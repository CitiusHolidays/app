import { tripSchedule } from '@citius/core/src/schedule';

import type { TripStage } from './model';
import { stepTitle, upNext } from './up-next';

/**
 * Today's stop for the tab accessory (board pick 01): the first line of today's day in the plan,
 * while the trip is under way and the plan has today. Null otherwise, and the accessory falls
 * back to the trip's timing ("Starts in 12 days").
 */
export function todayStop(plan: string, start: string, end: string, phase: TripStage['phase'], now: number) {
  if (phase !== 'ongoing' || !plan.trim()) return null;
  const choice = upNext(tripSchedule(plan, start, end, now).steps, { phase }, now);
  if (choice?.kind !== 'today') return null;
  return stepTitle(choice.step) || null;
}
