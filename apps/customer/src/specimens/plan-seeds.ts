import type { PlanDay, PlanStop, TripPlan } from '@citius/backend/customer';

/**
 * Fake trips whose plan comes with its own days, one for each time a trip page is opened: before the
 * trip, under way, after today's last time, and once it is over. The parts are the fields a trip
 * can have or lack: a day with no title, a stop with no time, a note, a meeting point, map words.
 */

function stop(id: string, time: string | null, place: string, more: Partial<PlanStop> = {}): PlanStop {
  return { endTime: null, id, mapPlace: null, meetingPoint: null, note: null, place, time, ...more };
}

/** The gondola and lunch have an end, so each stays on the card as "Now" until then; the coaches give way as they leave. */
const GULMARG = [
  stop('coach', '08:30', 'Coaches leave Srinagar', { meetingPoint: 'Hotel lobby' }),
  stop('gondola', '10:15', 'Gulmarg gondola to Kongdoori', { endTime: '12:30', mapPlace: 'Gulmarg Gondola, Gulmarg', meetingPoint: 'Gondola base station', note: 'Carry warm clothes.' }),
  stop('lunch', '13:00', 'Lunch in the meadow', { endTime: '14:30' }),
  stop('dinner', '20:00', 'Dinner on the houseboat', { mapPlace: 'Dal Lake, Srinagar' }),
];

/** Today's stops, all over by half past six in the morning, so the seed is right whenever it is opened after that. */
const EARLY = [stop('shikara', '05:00', 'Shikara ride at sunrise', { endTime: '06:00' }), stop('tea', '06:00', 'Tea at the floating market', { endTime: '06:30' })];

function days(today: PlanStop[]): Omit<PlanDay, 'date' | 'day'>[] {
  return [
    { stops: [stop('land', '14:20', 'Arrive in Srinagar'), stop('checkin', null, 'Houseboat check-in on Dal Lake', { mapPlace: 'Dal Lake, Srinagar' })], title: 'Srinagar' },
    { stops: [stop('gardens', '10:00', 'Mughal gardens', { mapPlace: 'Nishat Bagh, Srinagar', note: 'Nishat, then Shalimar.' })], title: null },
    { stops: today, title: 'Gulmarg' },
    { stops: [stop('saffron', '09:00', 'Pahalgam through the saffron fields of Pampore')], title: 'Pahalgam' },
    { stops: [], title: 'Free day' },
    { stops: [stop('fly', '11:45', 'Fly home from Srinagar', { meetingPoint: 'Hotel lobby' })], title: null },
  ];
}

const LENGTH = 6;

interface PlanSeed {
  id: string;
  /** How many days from today the trip starts. */
  start: number;
  today: PlanStop[];
}

const SEEDS: PlanSeed[] = [
  { id: 'seed-planAhead', start: 9, today: GULMARG },
  { id: 'seed-planToday', start: -2, today: GULMARG },
  { id: 'seed-planLate', start: -2, today: EARLY },
  { id: 'seed-planDone', start: -20, today: GULMARG },
];

/** The four trips, for `seed.ts`; `day` gives the calendar day that many days from today. */
export const PLAN_SEEDS = SEEDS.map(({ id, start, today }) => ({
  end: start + LENGTH - 1,
  id,
  plan: (now: number, day: (now: number, offset: number) => string): TripPlan => ({
    changeNote: 'The gondola moved from 09:30 to 10:15.',
    // An older app reads this; this one reads `days`.
    content: 'Day 1: Arrive in Srinagar.',
    days: days(today).map((item, index) => ({ ...item, date: day(now, start + index), day: index + 1 })),
    scope: 'group',
    title: 'Kashmir',
    updatedAt: now - 2 * 86_400_000,
    version: 3,
  }),
  start,
}));
