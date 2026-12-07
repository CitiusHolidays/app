import { tripSchedule } from '@citius/core/src/schedule';

import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';

import { upNextText } from './card-text';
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
    expect(words.weekday).toBeTruthy();
  });

  it('says how far away the first day is before the trip', () => {
    const now = at(2026, 12, 1);
    const words = upNextText(i18n, upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'upcoming' }, now)!);
    expect(words).toMatchObject({ after: null, figure: 'Day 1', label: 'Up next', rest: null, today: false });
    expect(words.when).toMatch(/^In 6 days · /);
  });

  it('says tomorrow for the day after today', () => {
    const now = at(2026, 12, 6);
    const words = upNextText(i18n, upNext(tripSchedule(PLAN, '2026-12-07', '2026-12-10', now).steps, { phase: 'upcoming' }, now)!);
    expect(words.when).toMatch(/^Tomorrow · /);
  });
});
