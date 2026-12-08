import { scheduleSteps, tripDays, tripSchedule } from './schedule';

const at = (year: number, month: number, day: number, hour = 10) => new Date(year, month - 1, day, hour).getTime();

describe('schedule steps', () => {
  it('turns "Day N" lines into dated steps and marks them done, today and upcoming', () => {
    const steps = scheduleSteps('Day 1: Arrive Denpasar.\nDay 2: Ubud tour.\nDay 3 - Free day', '2026-11-05', at(2026, 11, 6));
    expect(steps.map((step) => [step.dayLabel, step.text, step.state])).toEqual([
      ['Day 1', 'Arrive Denpasar.', 'done'],
      ['Day 2', 'Ubud tour.', 'current'],
      ['Day 3', 'Free day', 'upcoming'],
    ]);
    expect(steps[1]?.date).toBe(new Date(2026, 10, 6).getTime());
  });

  it('keeps lines under a day with that day, and splits days written on one line', () => {
    const steps = scheduleSteps('Day 1: Arrive. Day 2: Temple visit.\n- Lunch at the beach\n\nDay 3: Fly home', '2026-11-05', at(2026, 11, 1));
    expect(steps.map((step) => step.text)).toEqual(['Arrive.', 'Temple visit.\nLunch at the beach', 'Fly home']);
    expect(steps.every((step) => step.state === 'upcoming')).toBe(true);
  });

  it('leaves steps undated when the trip has no start date, and keeps free text as written', () => {
    expect(scheduleSteps('Day 1: Arrive', '', at(2026, 11, 6))[0]).toMatchObject({ date: null, state: 'undated' });
    expect(scheduleSteps('Airport pickup\nCity tour', '2026-11-05', at(2026, 11, 6))).toEqual([
      { date: null, dayLabel: null, key: 'line-0', state: 'undated', text: 'Airport pickup' },
      { date: null, dayLabel: null, key: 'line-1', state: 'undated', text: 'City tour' },
    ]);
    expect(scheduleSteps('   \n ', '2026-11-05', at(2026, 11, 6))).toEqual([]);
  });

  it('does not split on a day mentioned mid-sentence', () => {
    expect(scheduleSteps('Day 1: Arrive. Return flight on Day 3.', '2026-11-05', at(2026, 11, 6))).toHaveLength(1);
  });
});

describe('schedule steps with the date after the day', () => {
  // As the test server writes the programme: the date in brackets after the day number.
  const SERVER = [
    'Day 1 (2026-12-06): Arrival in Jaipur, traditional welcome at the hotel.',
    'Day 2 (2026-12-07): 07:30 coaches leave for Amber Fort, 16:00 bazaar walk.',
    'Day 3 (2026-12-08): 09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.',
  ].join('\n');

  it('takes the bracketed date out of the text and dates the step by it', () => {
    const steps = scheduleSteps(SERVER, '2026-12-06', at(2026, 12, 7));
    expect(steps.map((step) => [step.dayLabel, step.text, step.state])).toEqual([
      ['Day 1', 'Arrival in Jaipur, traditional welcome at the hotel.', 'done'],
      ['Day 2', '07:30 coaches leave for Amber Fort, 16:00 bazaar walk.', 'current'],
      ['Day 3', '09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.', 'upcoming'],
    ]);
    expect(steps[2]?.date).toBe(new Date(2026, 11, 8).getTime());
  });

  it("goes by the line's date when the day numbers disagree with the travel start", () => {
    // The trip starts a day later than the programme counts.
    const steps = scheduleSteps(SERVER, '2026-12-07', at(2026, 12, 7));
    expect(steps.map((step) => step.date)).toEqual([new Date(2026, 11, 6).getTime(), new Date(2026, 11, 7).getTime(), new Date(2026, 11, 8).getTime()]);
    expect(steps[1]?.state).toBe('current');
  });

  it('reads "(7 Dec)" and "[Dec 7, 2026]", and days written on one line', () => {
    const steps = scheduleSteps('Day 1 (6 Dec): Arrive. Day 2 [Dec 7, 2026] - Amber Fort.', '', at(2026, 12, 7));
    expect(steps.map((step) => [step.text, step.date, step.state])).toEqual([
      ['Arrive.', new Date(2026, 11, 6).getTime(), 'done'],
      ['Amber Fort.', new Date(2026, 11, 7).getTime(), 'current'],
    ]);
  });

  it('puts a yearless date in the new year when the trip crosses it', () => {
    const steps = scheduleSteps('Day 1 (30 Dec): Arrive\nDay 4 (2 Jan): Fly home', '2026-12-30', at(2026, 12, 7));
    expect(steps[1]?.date).toBe(new Date(2027, 0, 2).getTime());
  });

  it('keeps a bracket that is no date, and reads day ranges', () => {
    const steps = scheduleSteps('Day 2 (Jaipur): Fort\nDay 4-5: Udaipur\nDay 6 - 08:00 checkout', '2026-12-06', at(2026, 12, 7));
    expect(steps.map((step) => [step.dayLabel, step.text])).toEqual([
      ['Day 2', '(Jaipur) Fort'],
      ['Day 4–5', 'Udaipur'],
      ['Day 6', '08:00 checkout'],
    ]);
  });
});

describe('tripSchedule', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();

  it('falls back to one step per travel day when the itinerary has no days', () => {
    const { steps, summary } = tripSchedule('7-day Bali programme', '2026-11-04', '2026-11-06', at(2026, 11, 5));
    expect(summary).toBe('7-day Bali programme');
    expect(steps.map((step) => [step.dayLabel, step.state, step.text])).toEqual([
      ['Day 1', 'done', ''],
      ['Day 2', 'current', ''],
      ['Day 3', 'upcoming', ''],
    ]);
  });

  it('keeps the itinerary days when there are some', () => {
    const { steps, summary } = tripSchedule('Day 1: Arrive\nDay 2: Tour', '2026-11-04', '2026-11-10', at(2026, 11, 5));
    expect(summary).toBeNull();
    expect(steps).toHaveLength(2);
  });

  it('gives nothing extra without usable dates', () => {
    expect(tripSchedule('Programme', '', '', at(2026, 11, 5)).steps).toHaveLength(1);
    expect(tripDays('2026-11-10', '2026-11-04', at(2026, 11, 5))).toEqual([]);
  });
});
