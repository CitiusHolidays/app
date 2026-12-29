import { planSchedule } from '@/features/plan/plan-schedule';
import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';
import { PLAN_SEEDS } from '@/specimens/plan-seeds';

import { todayStop } from './accessory';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

const en = createI18n(languageFor('en')!);
const TRIP = { travelEndDate: '2026-12-10', travelStartDate: '2026-12-07' };
const TEXT = 'Day 1: Arrive in Srinagar.\nDay 2: Shikara on Dal Lake.\nDay 3: Gulmarg gondola\nLunch in the meadow.\nDay 4: Pahalgam.';
const on = (day: number) => new Date(2026, 11, day).getTime();
const clock = (hours: number, minutes = 0) => hours * 60 + minutes;
const fromText = (content: string, day: number) =>
  todayStop(en, planSchedule({ changeNote: null, content, title: 'Kashmir', updatedAt: 0, version: 1 }, TRIP, on(day)).steps, on(day), clock(10));

describe("today's stop, above the tabs", () => {
  const plan = PLAN_SEEDS.find((seed) => seed.id === 'seed-planToday')!.plan(on(9), (now, offset) => {
    const date = new Date(now + offset * 86_400_000);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  });
  const { steps } = planSchedule(plan, TRIP, on(9));

  it("follows the day's own stops, with the time each starts, as the Up next card does", () => {
    expect(todayStop(en, steps, on(9), clock(9, 41))).toEqual({ place: 'Gulmarg gondola to Kongdoori', time: '10:15' });
    // Still on, so where to be stays up.
    expect(todayStop(en, steps, on(9), clock(11))).toEqual({ place: 'Gulmarg gondola to Kongdoori', time: '10:15' });
    expect(todayStop(en, steps, on(9), clock(12, 30))).toEqual({ place: 'Lunch in the meadow', time: '13:00' });
  });

  it("reads a plan with no days of its own by the first line of today's text", () => {
    expect(fromText(TEXT, 9)).toEqual({ place: 'Gulmarg gondola', time: null });
    expect(fromText(TEXT, 8)).toEqual({ place: 'Shikara on Dal Lake', time: null });
    expect(fromText('Day 3: 09:30 Coaches leave Srinagar.', 9)).toEqual({ place: '09:30 Coaches leave Srinagar', time: null });
  });

  it("never gives the day's first line a time from elsewhere in the text", () => {
    expect(fromText('Day 3: Mughal gardens\nLunch\nCoach leaves 16:30', 9)).toEqual({ place: 'Mughal gardens', time: null });
    expect(fromText('Day 3: Arrive in Srinagar.\nDinner on the houseboat at 20:00.', 9)).toEqual({ place: 'Arrive in Srinagar', time: null });
  });

  it('is nothing before the trip, after it, with no plan or on a day with no words', () => {
    expect(fromText(TEXT, 1)).toBeNull();
    expect(fromText(TEXT, 20)).toBeNull();
    expect(todayStop(en, [], on(9), clock(10))).toBeNull();
    expect(fromText('A week in Kashmir.', 8)).toBeNull();
  });
});
