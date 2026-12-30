import type { PlanDay, TripPlan } from '@citius/backend/customer';
import { tripSchedule } from '@citius/core/src/schedule';

import { stepTitle } from '@/features/trips/up-next';

import { dayPlan } from './day-plan';
import { planSchedule } from './plan-schedule';

const TRIP = { travelEndDate: '2026-12-13', travelStartDate: '2026-12-09' };
const NOW = new Date(2026, 11, 11).getTime();
const CONTENT = 'Day 1: Arrive in Srinagar.\nDay 2: Shikara on Dal Lake.\nDay 3: 08:30 Coaches leave Srinagar. 10:15 Gulmarg gondola.';

const DAYS: PlanDay[] = [
  { date: '2026-12-09', day: 1, stops: [], title: 'Srinagar' },
  { date: null, day: 2, stops: [{ endTime: null, id: 'x', mapPlace: null, meetingPoint: null, note: null, place: 'Mughal gardens', time: '10:00' }], title: null },
  {
    date: '2026-12-11',
    day: 3,
    stops: [
      { endTime: '10:00', id: 'coach', mapPlace: null, meetingPoint: 'Hotel lobby', note: null, place: 'Coaches leave Srinagar', time: '08:30' },
      { endTime: null, id: 'gondola', mapPlace: 'Gulmarg Gondola', meetingPoint: null, note: 'Carry warm clothes. Back by 5 pm.', place: 'Dr. Rao meets us at Gulmarg: gondola', time: '10:15' },
    ],
    title: 'Gulmarg',
  },
];
const plan = (more: Partial<TripPlan>): TripPlan => ({ content: CONTENT, title: 'Kashmir', updatedAt: 0, version: 1, ...more });

describe('the plan as its days', () => {
  it('shows the times, notes, meeting points and map words as sent, not read out of the words', () => {
    const { steps } = planSchedule(plan({ days: DAYS }), TRIP, NOW);
    const rows = dayPlan(steps, { destination: 'Kashmir', minutes: 9 * 60, phase: 'ongoing' }).rows.flatMap((row) => (row.kind === 'stop' && row.day === 2 ? [row] : []));
    expect(rows.map(({ state, stop }) => ({ map: stop.mapQuery, meet: stop.meetingPoint, note: stop.note, place: stop.place, state, time: stop.time }))).toEqual([
      { map: null, meet: 'Hotel lobby', note: null, place: 'Coaches leave Srinagar', state: 'now', time: '08:30–10:00' },
      { map: 'Gulmarg Gondola', meet: null, note: 'Carry warm clothes. Back by 5 pm.', place: 'Dr. Rao meets us at Gulmarg: gondola', state: 'next', time: '10:15' },
    ]);
  });

  it("dates a day by its own date, else from the trip's start, and titles it by its title, else its first stop", () => {
    const { steps } = planSchedule(plan({ days: DAYS }), TRIP, NOW);
    expect(steps.map((step) => [step.dayLabel, step.state, step.date && new Date(step.date).getDate(), stepTitle(step)])).toEqual([
      ['Day 1', 'done', 9, 'Srinagar'],
      ['Day 2', 'done', 10, '10:00 Mughal gardens'],
      ['Day 3', 'current', 11, 'Gulmarg'],
    ]);
  });

  it('marks the hotel by the words of a stop, but not a night on the way', () => {
    const marked = (place: string) => planSchedule(plan({ days: [{ ...DAYS[1]!, stops: [{ ...DAYS[1]!.stops[0]!, place }] }] }), TRIP, NOW).steps[0]!.stops?.[0]?.stay;
    expect(['Check in at the hotel', 'Overnight in Kyoto', 'Overnight train to Varanasi', 'Mughal gardens'].map(marked)).toEqual([true, true, false, false]);
  });

  it('reads the text as before when the days are missing or empty', () => {
    const asBefore = tripSchedule(CONTENT, TRIP.travelStartDate, TRIP.travelEndDate, NOW);
    expect(planSchedule(plan({}), TRIP, NOW)).toEqual({ published: true, ...asBefore });
    expect(planSchedule(plan({ days: [] }), TRIP, NOW)).toEqual({ published: true, ...asBefore });
    expect(planSchedule(null, TRIP, NOW)).toMatchObject({ published: false, steps: { length: 5 } });
    expect(planSchedule(plan({ content: ' ' }), TRIP, NOW).published).toBe(false);
  });
});
