import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';

import { datesAndNights, windowDates, windowTiming, groupUnder, ownGroup } from './labels';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));

const en = createI18n(languageFor('en')!);
const hi = createI18n(languageFor('hi')!);
const dates = (start: string | null, end: string | null, phase: 'ongoing' | 'past' | 'upcoming' = 'upcoming', i18n = en) =>
  // Which of its spaces may break a line has a test of its own.
  windowDates(i18n, { travelEndDate: end, travelStartDate: start }, { phase }).replaceAll('\u00a0', ' ');

describe('where a line of dates may break', () => {
  const trip = { travelEndDate: '2026-12-16', travelStartDate: '2026-12-09' };
  /** The pieces a line can be broken into. */
  const pieces = (text: string | null) => (text ?? '').split(' ');

  it.each([en, hi])('keeps each number with its word', (i18n) => {
    for (const text of [datesAndNights(i18n, trip), windowDates(i18n, trip, { phase: 'upcoming' })]) {
      expect(pieces(text).filter((piece) => /^\d{1,2}$/.test(piece))).toEqual([]);
    }
  });

  it('still breaks between the dates and the nights', () => {
    expect(pieces(datesAndNights(en, trip))).toEqual(['9–16\u00a0Dec', '2026', '·', '7\u00a0nights']);
  });
});

describe("a trip's dates under its window", () => {
  it('writes the months out, and the month and year once when both days share them', () => {
    expect(dates('2026-12-09', '2026-12-16')).toBe('9 to 16 December 2026, 7 nights');
    expect(dates('2026-11-28', '2026-12-05')).toBe('28 November to 5 December 2026, 7 nights');
    expect(dates('2026-12-28', '2027-01-04')).toBe('28 December 2026 to 4 January 2027, 7 nights');
    expect(dates('2026-12-09', '2026-12-10')).toBe('9 to 10 December 2026, 1 night');
  });

  it('leaves the nights out once the trip is over', () => {
    expect(dates('2026-07-24', '2026-07-28', 'past')).toBe('24 to 28 July 2026');
  });

  it('says a single day once, one date alone, and that there is none yet', () => {
    expect(dates('2026-12-09', '2026-12-09')).toBe('9 December 2026');
    expect(dates('2026-12-09', null)).toBe('9 December 2026');
    expect(dates(null, null)).toBe('No dates yet');
    expect(dates('soon', null)).toBe('No dates yet');
  });

  it("takes only the month's name from the phone, so no comma or order of its own gets in", () => {
    const format = jest.spyOn(Intl, 'DateTimeFormat');
    const kannada = createI18n(languageFor('kn')!);
    dates('2026-12-09', '2027-01-16', 'upcoming', kannada);
    dates('2026-12-09', '2027-01-16', 'upcoming', kannada);
    expect(format.mock.calls).toEqual([[kannada.language.intl, { month: 'long', timeZone: 'UTC' }]]);
    format.mockRestore();
  });

  it('reads in Hindi', () => {
    expect(dates('2026-12-09', '2026-12-16', 'upcoming', hi)).toBe('9 से 16 दिसंबर 2026, 7 रातें');
  });
});

it('says where a trip stands, and nothing when its dates already do', () => {
  expect(windowTiming(en, { days: 12, kind: 'countdown' })).toBe('12\u00a0days to go');
  expect(windowTiming(en, { days: 1, kind: 'countdown' })).toBe('Starts tomorrow');
  expect(windowTiming(en, { days: 0, kind: 'countdown' })).toBe('Starts today');
  expect(windowTiming(en, { day: 3, kind: 'progress', total: 8 })).toBe('Day\u00a03 of\u00a08');
  expect(windowTiming(en, { kind: 'done' })).toBeNull();
  expect(windowTiming(en, { kind: 'unknown' })).toBeNull();
});

describe("the traveller's own group", () => {
  const summary = (groupCode?: string | null) => ({ groupCode });
  const detail = (me: string | null | undefined, trip?: string | null) =>
    ({ me: me === undefined ? null : { fullName: 'Asha', groupCode: me, travellerId: 'me' }, trip: { groupCode: trip } }) as unknown as Parameters<typeof ownGroup>[1];

  it('is there from whichever answer has it, their own row first', () => {
    expect(ownGroup(summary('K02'), undefined)).toBe('K02');
    expect(ownGroup(summary(), detail('K02'))).toBe('K02');
    expect(ownGroup(summary('K01'), detail('K02', 'K01'))).toBe('K02');
    expect(ownGroup(summary('K02'), detail(null))).toBe('K02');
    // Someone with no row of their own on the trip.
    expect(ownGroup(summary('K02'), detail(undefined))).toBe('K02');
  });

  it('is nothing for a traveller with no group', () => {
    expect(ownGroup(summary(null), detail(null, null))).toBeNull();
    expect(ownGroup(summary(), detail(undefined))).toBeNull();
  });
});

describe("the group's name under the place", () => {
  it.each([
    ['Rao family · Japan', 'Japan', 'Rao family'],
    ['Japan - Rao family', 'Japan', 'Rao family'],
    ['Rao family, bali', 'Bali, Indonesia', 'Rao family'],
    ['Acme · Japan · Batch 2', 'Japan: Tokyo and Kyoto', 'Acme · Batch 2'],
    // More than the place, or the place inside a name, stays as the office typed it.
    ['Sunrise Tours · Japan in winter', 'Japan', 'Sunrise Tours · Japan in winter'],
    ['Japan-Nepal friends', 'Japan', 'Japan-Nepal friends'],
    ['Mehta wedding party', 'Santorini', 'Mehta wedding party'],
  ])('%s under %s', (group, place, shown) => {
    expect(groupUnder(group, place)).toBe(shown);
  });

  it('is left out when it is the place alone', () => {
    expect(groupUnder('Japan', 'Japan')).toBeNull();
    expect(groupUnder(' ', 'Japan')).toBeNull();
  });
});
