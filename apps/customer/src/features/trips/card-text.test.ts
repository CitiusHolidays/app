import { tripSchedule } from '@citius/core/src/schedule';

import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';

import { dayAndDate, upNextText } from './card-text';
import { upNext } from './up-next';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));

const i18n = createI18n(languageFor('en')!);
const PLAN = 'Day 1: Arrive in Srinagar.\nDay 2: Shikara on Dal Lake.\nDay 3: Gulmarg gondola\nLunch in the meadow.\nDay 4: Pahalgam.';
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();

describe('the up-next card words', () => {
  it('reads today, the day, its first line, the rest, and the day after', () => {
    const now = at(2026, 12, 9);
    const choice = upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'ongoing' }, now)!;
    const words = upNextText(i18n, choice);
    expect(words).toMatchObject({ figure: 'Day 3', label: 'Today', rest: 'Lunch in the meadow.', title: 'Gulmarg gondola', today: true });
    expect(words.after).toBe('After that: Day 4: Pahalgam');
    expect(words.weekday).toBe(i18n.weekday(new Date(2026, 11, 9).getTime()));
    // The date is said once, beside the figure: no second date line under the title today.
    expect(words.when).toBeNull();
  });

  it('says how far away the first day is before the trip', () => {
    const now = at(2026, 12, 1);
    const words = upNextText(i18n, upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'upcoming' }, now)!);
    expect(words).toMatchObject({ after: null, figure: 'Day 1', label: 'Up next', rest: null, today: false });
    expect(words.when).toBe('In 6 days');
  });

  it('says tomorrow for the day after today', () => {
    const now = at(2026, 12, 6);
    const words = upNextText(i18n, upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'upcoming' }, now)!);
    expect(words.when).toBe('Tomorrow');
  });
});

describe('a day with its date', () => {
  const steps = tripSchedule(PLAN, '2026-12-07', '2026-12-10', at(2026, 12, 9)).steps;
  const day3 = steps.find((step) => step.dayLabel?.startsWith('Day 3'))!;

  it('says the day and its date once', () => {
    const kicker = dayAndDate(i18n, day3);
    expect(kicker).toBe(`Day 3 · ${i18n.weekday(day3.date!)}`);
    const dayOfMonth = new Date(day3.date!).getDate();
    expect(kicker.match(new RegExp(`\\b${dayOfMonth}\\b`, 'g'))).toHaveLength(1);
    expect(kicker.match(/Dec/g)).toHaveLength(1);
  });

  it('leaves out what the day does not have', () => {
    expect(dayAndDate(i18n, { date: null, dayLabel: 'Day 2' })).toBe('Day 2');
    expect(dayAndDate(i18n, { date: day3.date, dayLabel: null })).toBe(i18n.weekday(day3.date!));
  });
});
