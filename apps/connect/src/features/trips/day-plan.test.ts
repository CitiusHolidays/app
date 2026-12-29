import { clockTimes, countdownLabel, dayPlan, dayRun, minutesUntil, programmeLine, withoutLeadingTime } from './day-plan';

const ITINERARY = 'Day 1: Arrive Jaipur, hotel check-in.\nDay 2: City Palace.\nDay 3: Amber Fort, bus 7:30 pm from the lobby.\nDay 4-5: Udaipur';
const pack = (itineraryText: string, note?: string) => ({
  contacts: [
    { name: 'Ops', role: 'Operations' },
    { name: 'TM', note, role: 'Tour manager · Bus 1' },
  ],
  schedule: { itineraryText, proposalCode: 'P' },
  travelEndDate: '2026-11-12',
  travelStartDate: '2026-11-07',
});
const on = (day: number, hour = 6) => new Date(2026, 10, 6 + day, hour, 0).getTime();

describe('dayPlan', () => {
  it("finds today's programme line by its day number, and the time in it", () => {
    expect(dayPlan(pack(ITINERARY), on(3))).toEqual({
      day: 3,
      note: null,
      times: ['19:30'],
      title: 'Amber Fort, bus 7:30 pm from the lobby',
      totalDays: 6,
    });
  });

  it("takes the time from the tour manager's note when the line has none", () => {
    expect(dayPlan(pack(ITINERARY, 'Lobby at 07:15 daily'), on(2))).toMatchObject({ note: 'Lobby at 07:15 daily', times: ['07:15'], title: 'City Palace' });
  });

  it('answers a range of days', () => {
    expect(dayPlan(pack(ITINERARY), on(5)).title).toBe('Udaipur');
  });

  it('has no line when the programme does not name today, and no day when the trip is not on', () => {
    expect(dayPlan(pack('Arrive and rest.'), on(1))).toMatchObject({ day: 1, times: [], title: null });
    expect(dayPlan(pack(ITINERARY, 'Lobby at 07:15'), on(-2))).toMatchObject({ day: null, times: [], title: null, totalDays: null });
  });
});

describe('clockTimes', () => {
  it.each([
    ['Bus 07:30 from gate 2', ['07:30']],
    ['meet at 7.05', ['07:05']],
    ['12:10 am check-out', ['00:10']],
    ['dinner 8:00 p.m.', ['20:00']],
    ['Room 1203', []],
    ['Flight AI 2430', []],
  ])('%s → %s', (text, times) => {
    expect(clockTimes(text)).toEqual(times);
  });
});

describe('programmeLine', () => {
  it('accepts "Day 03 -" and "day 3." prefixes', () => {
    expect(programmeLine('Day 03 - Fort', 3)).toBe('Fort');
    expect(programmeLine('day 3. Fort.', 3)).toBe('Fort');
  });
});

describe('the test server programme', () => {
  // As the test server writes it: one line per day, the date in brackets after the day number.
  const SERVER = [
    'Day 1 (2026-12-06): Arrive Jaipur, 19:00 welcome dinner.',
    'Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.',
    'Day 3 (2026-12-08): Free morning, 14:00 cooking class.',
  ].join('\n');
  const trip = (itineraryText: string, travelStartDate = '2026-12-06') => ({
    contacts: [],
    schedule: { itineraryText, proposalCode: 'P' },
    travelEndDate: '2026-12-10',
    travelStartDate,
  });
  const at = (hour: number, minute = 0) => new Date(2026, 11, 7, hour, minute).getTime();

  it("finds today's line and every time in it", () => {
    expect(dayPlan(trip(SERVER), at(6))).toEqual({
      day: 2,
      note: null,
      times: ['07:30', '16:00'],
      title: '07:30 coaches leave for Amber Fort … 16:00 bazaar walk',
      totalDays: 5,
    });
  });

  it('goes by the bracketed date when the day numbers disagree with the travel dates', () => {
    // The trip starts a day later than the programme counts: today is its Day 1, the line's Day 2.
    expect(dayPlan(trip(SERVER, '2026-12-07'), at(6)).title).toBe('07:30 coaches leave for Amber Fort … 16:00 bazaar walk');
  });

  it('reads "7 Dec" dates, and days written on one line', () => {
    const short = 'Day 1 (6 Dec): Arrive. Day 2 (7 Dec): 07:30 coaches leave for Amber Fort … 16:00 bazaar walk.';
    expect(programmeLine(short, 9, at(6))).toBe('07:30 coaches leave for Amber Fort … 16:00 bazaar walk');
    expect(programmeLine('Day 2 [Dec 7, 2026] - Fort', 9, at(6))).toBe('Fort');
  });

  it('still takes the plain forms, and a bracket that is not a date', () => {
    expect(programmeLine('Day 2: Fort', 2, at(6))).toBe('Fort');
    expect(programmeLine('Day 2 (Monday): Fort', 2, at(6))).toBe('Fort');
  });

  it('has a time still to come until it has passed, and none once the day is done', () => {
    const { times } = dayPlan(trip(SERVER), at(6));
    const toCome = (now: number) => times.filter((time) => minutesUntil(time, now) !== null);
    expect(toCome(at(6))).toEqual(['07:30', '16:00']);
    expect(toCome(at(7, 30))).toEqual(['07:30', '16:00']);
    expect(toCome(at(9))).toEqual(['16:00']);
    expect(toCome(at(17))).toEqual([]);
  });
});

describe('withoutLeadingTime', () => {
  const LINE = '09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night';

  it('drops the time the hero already shows, and keeps the later ones', () => {
    expect(withoutLeadingTime(LINE, '09:00')).toBe('Team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night');
    expect(withoutLeadingTime('9.00 am - lobby call', '09:00')).toBe('Lobby call');
    expect(withoutLeadingTime('07:30: coaches leave', '07:30')).toBe('Coaches leave');
  });

  it('leaves the line alone when it opens with another time, no time, or only the time', () => {
    expect(withoutLeadingTime(LINE, '15:30')).toBe(LINE);
    expect(withoutLeadingTime('Amber Fort, bus 07:30', '07:30')).toBe('Amber Fort, bus 07:30');
    expect(withoutLeadingTime('09:00', '09:00')).toBe('09:00');
    expect(withoutLeadingTime(LINE, null)).toBe(LINE);
  });

  it('reads the test server line from the programme to the card', () => {
    const programme = 'Day 3 (2026-12-08): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.';
    const title = programmeLine(programme, 3, new Date(2026, 11, 8, 5, 34).getTime());
    expect(withoutLeadingTime(title ?? '', '09:00')).toBe('Team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night');
  });
});

describe('clockTimes', () => {
  it('finds every time in order', () => {
    expect(clockTimes('07:30 coaches leave … 4:15 pm bazaar walk, room 1203')).toEqual(['07:30', '16:15']);
  });
});

describe('minutesUntil and countdownLabel', () => {
  const now = new Date(2026, 10, 9, 7, 6, 30).getTime();
  it('counts whole minutes to a time later today, and nothing once it has passed', () => {
    expect(minutesUntil('07:30', now)).toBe(24);
    expect(minutesUntil('07:00', now)).toBeNull();
    expect(minutesUntil(null, now)).toBeNull();
  });
  it('reads as a short countdown', () => {
    expect(countdownLabel(0)).toBe('now');
    expect(countdownLabel(24)).toBe('in 24 min');
    expect(countdownLabel(65)).toBe('in 1 h 05');
    expect(countdownLabel(60)).toBe('in 1 h');
    expect(countdownLabel(180)).toBe('in 3 h');
  });
});

describe('dayRun', () => {
  it('reads a line of timed stops as each time and what happens then', () => {
    expect(dayRun('09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night')).toEqual([
      { time: '09:00', what: 'Team-building at the resort' },
      { time: '15:30', what: 'Hawa Mahal visit' },
      { time: '20:00', what: 'Awards night' },
    ]);
  });

  it('drops the joining words and dots between stops, and reads a 12-hour clock', () => {
    expect(dayRun('07:30 coaches leave for Amber Fort … 4:00 pm bazaar walk, and 7.30 pm dinner.')).toEqual([
      { time: '07:30', what: 'Coaches leave for Amber Fort' },
      { time: '16:00', what: 'Bazaar walk' },
      { time: '19:30', what: 'Dinner' },
    ]);
  });

  it('is no run when the line does not open with a time, names one time, or has a bare time', () => {
    expect(dayRun('Land at 09:30, transfer to the hotel, 13:00 lunch')).toEqual([]);
    expect(dayRun('09:00 city tour')).toEqual([]);
    expect(dayRun('09:00 city tour, 15:30')).toEqual([]);
    expect(dayRun(null)).toEqual([]);
  });
});
