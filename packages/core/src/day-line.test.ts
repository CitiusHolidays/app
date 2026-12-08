import { lineDate, parseDayLine, programmeLines } from './day-line';

describe('parseDayLine', () => {
  it('reads the test server line, date and all', () => {
    expect(parseDayLine('Day 3 (2026-12-08): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.')).toEqual({
      bracket: '2026-12-08',
      date: { day: 8, month: 11, year: 2026 },
      from: 3,
      text: '09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.',
      to: 3,
    });
  });

  it('reads the plain forms, ranges, and no day at all', () => {
    expect(parseDayLine('Day 03 - Fort')).toMatchObject({ bracket: null, from: 3, text: 'Fort', to: 3 });
    expect(parseDayLine('day 4-5: Udaipur')).toMatchObject({ from: 4, text: 'Udaipur', to: 5 });
    expect(parseDayLine('Day 1 - 08:00 breakfast')).toMatchObject({ from: 1, text: '08:00 breakfast', to: 1 });
    expect(parseDayLine('Day 2 (Monday): Fort')).toMatchObject({ bracket: 'Monday', date: null, text: 'Fort' });
    expect(parseDayLine('Airport pickup')).toBeNull();
  });
});

describe('lineDate', () => {
  it.each([
    ['2026-12-07', { day: 7, month: 11, year: 2026 }],
    ['7 Dec', { day: 7, month: 11, year: null }],
    ['Dec 7, 2026', { day: 7, month: 11, year: 2026 }],
    ['7 December 2026', { day: 7, month: 11, year: 2026 }],
    ['Monday', null],
    ['2026-13-07', null],
  ])('%s', (label, date) => {
    expect(lineDate(label)).toEqual(date);
  });
});

describe('programmeLines', () => {
  it('splits days written on one line, not a day mentioned mid-sentence', () => {
    expect(programmeLines('Day 1 (6 Dec): Arrive. Day 2: Fort. Return on Day 3.')).toEqual(['Day 1 (6 Dec): Arrive.', 'Day 2: Fort. Return on Day 3.']);
  });
});
