import { tripSchedule } from '@citius/core/src/schedule';

import { dayPlan, minuteOfDay, type StopState } from './day-plan';
import { focusOfRow, openingStop, pagerFocus, stopsByDay } from './stop-pager';

const BALI = [
  'Day 1 (2026-12-06): Arrive Denpasar. Check-in at the resort.',
  'Day 2 (2026-12-07):',
  'Day 3 (2026-12-08): Dealers conference at the hotel ballroom, 09:30 to 13:00. Evening beach dinner.',
  'Day 4 (2026-12-09): 07:15 Nusa Penida day cruise. 18:00 Farewell dinner.',
].join('\n');

function planAt(hour: number, minute = 0) {
  const now = new Date(2026, 11, 8, hour, minute).getTime();
  const { steps } = tripSchedule(BALI, '2026-12-06', '2026-12-09', new Date(2026, 11, 8).getTime());
  return dayPlan(steps, { destination: 'Bali', minutes: minuteOfDay(now), phase: 'ongoing' });
}

const states = (...list: StopState[]) => list.map((state) => ({ state }));

describe("the day plan's map pager", () => {
  it("gives each day its stops in order, with their rows in the list", () => {
    const plan = planAt(10);
    const days = stopsByDay(plan);
    expect(days.map((stops) => stops.map((stop) => stop.stop.place))).toEqual([
      ['Arrive Denpasar'],
      [],
      ['Dealers conference at the hotel ballroom', 'Evening beach dinner'],
      ['Nusa Penida day cruise', 'Farewell dinner'],
    ]);
    for (const stops of days) {
      for (const stop of stops) expect(plan.rows[stop.row]).toMatchObject({ kind: 'stop', stop: stop.stop });
    }
  });

  it('opens a day on the stop happening now, else the next, else the first still to come', () => {
    expect(openingStop(states('done', 'now', 'next'), true)).toBe(1);
    expect(openingStop(states('done', 'next', 'ahead'), true)).toBe(1);
    expect(openingStop(states('done', 'ahead'), true)).toBe(1);
    expect(openingStop(states('ahead', 'ahead'), false)).toBe(0);
  });

  it('opens a day all done on its last stop when it is today, on its first when it has gone by', () => {
    expect(openingStop(states('done', 'done', 'done'), true)).toBe(2);
    expect(openingStop(states('done', 'done', 'done'), false)).toBe(0);
    expect(openingStop([], true)).toBe(0);
  });

  it("opens on today's conference while it runs, and on the beach dinner once it is over", () => {
    const during = planAt(10);
    const todays = during.days.map((step) => step.state === 'current');
    expect(pagerFocus(stopsByDay(during), todays, 2)).toEqual({ day: 2, page: 0 });
    const after = planAt(14);
    expect(pagerFocus(stopsByDay(after), todays, 2)).toEqual({ day: 2, page: 1 });
  });

  it('shows the nearest day before a day with no stops, else the nearest after, and nothing for a plan with none', () => {
    const plan = planAt(10);
    const days = stopsByDay(plan);
    const todays = plan.days.map(() => false);
    expect(pagerFocus(days, todays, 1)).toEqual({ day: 0, page: 0 });
    expect(pagerFocus([[], days[3]!], [false, false], 0)).toEqual({ day: 1, page: 0 });
    expect(pagerFocus([[], []], [false, false], 1)).toBeNull();
    expect(pagerFocus([], [], 0)).toBeNull();
  });

  it("finds a list stop's day and its place among that day's stops", () => {
    const plan = planAt(10);
    const days = stopsByDay(plan);
    const dinner = days[2]![1]!;
    expect(focusOfRow(days, dinner.row)).toEqual({ day: 2, page: 1 });
    const headingRow = plan.rows.findIndex((row) => row.kind === 'day');
    expect(focusOfRow(days, headingRow)).toBeNull();
  });
});
