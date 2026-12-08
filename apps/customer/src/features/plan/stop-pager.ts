import type { DayPlan, PlanStop, StopState } from './day-plan';

/**
 * The day plan's map pager (C9b): it pages through one day's stops, a stop to a card, and keeps
 * in step with the list below it. These say which day it shows, and which stop it opens on.
 */

export interface PagerStop {
  /** The stop's row in the plan's list. */
  row: number;
  stop: PlanStop;
  state: StopState;
}

/** The day the pager shows and the page (that day's stop) it is on. */
export interface PagerFocus {
  day: number;
  page: number;
}

/** Each day's stops, in the order written, with their rows in the list. */
export function stopsByDay(plan: Pick<DayPlan, 'days' | 'rows'>): PagerStop[][] {
  const days: PagerStop[][] = plan.days.map(() => []);
  plan.rows.forEach((row, index) => {
    if (row.kind === 'stop') days[row.day]?.push({ row: index, state: row.state, stop: row.stop });
  });
  return days;
}

/**
 * The stop a day's pager opens on: the one happening now, else the next (board pick 23), else the
 * first still to come. A day all done opens on its first stop, or on its last when it is today
 * (the stop just over).
 */
export function openingStop(stops: readonly Pick<PagerStop, 'state'>[], today: boolean) {
  const now = stops.findIndex((stop) => stop.state === 'now');
  if (now >= 0) return now;
  const next = stops.findIndex((stop) => stop.state === 'next');
  if (next >= 0) return next;
  const ahead = stops.findIndex((stop) => stop.state !== 'done');
  if (ahead >= 0) return ahead;
  return today ? Math.max(0, stops.length - 1) : 0;
}

/**
 * What the pager shows while `day` is at the top of the list: that day on its opening stop. A
 * day with no stops shows the nearest day before it that has some (else the nearest after), so
 * the panel never empties; null when no day has a stop.
 */
export function pagerFocus(days: readonly (readonly PagerStop[])[], todays: readonly boolean[], day: number): PagerFocus | null {
  let at = -1;
  for (let index = Math.min(day, days.length - 1); index >= 0; index -= 1) {
    if (days[index]!.length) {
      at = index;
      break;
    }
  }
  if (at < 0) at = days.findIndex((stops, index) => index > day && stops.length > 0);
  if (at < 0) return null;
  return { day: at, page: openingStop(days[at]!, todays[at] ?? false) };
}

/** Where the pager goes for the stop on list row `row`: its day, and its place among that day's stops; null for a row that is no stop. */
export function focusOfRow(days: readonly (readonly PagerStop[])[], row: number): PagerFocus | null {
  for (let day = 0; day < days.length; day += 1) {
    const page = days[day]!.findIndex((stop) => stop.row === row);
    if (page >= 0) return { day, page };
  }
  return null;
}
