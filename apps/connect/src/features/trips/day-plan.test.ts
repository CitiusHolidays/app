import { countdownLabel, dayPlan, firstTime, minutesUntil, programmeLine } from './day-plan';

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
      time: '19:30',
      title: 'Amber Fort, bus 7:30 pm from the lobby',
      totalDays: 6,
    });
  });

  it("takes the time from the tour manager's note when the line has none", () => {
    expect(dayPlan(pack(ITINERARY, 'Lobby at 07:15 daily'), on(2))).toMatchObject({ note: 'Lobby at 07:15 daily', time: '07:15', title: 'City Palace' });
  });

  it('answers a range of days', () => {
    expect(dayPlan(pack(ITINERARY), on(5)).title).toBe('Udaipur');
  });

  it('has no line when the programme does not name today, and no day when the trip is not on', () => {
    expect(dayPlan(pack('Arrive and rest.'), on(1))).toMatchObject({ day: 1, time: null, title: null });
    expect(dayPlan(pack(ITINERARY, 'Lobby at 07:15'), on(-2))).toMatchObject({ day: null, time: null, title: null, totalDays: null });
  });
});

describe('firstTime', () => {
  it.each([
    ['Bus 07:30 from gate 2', '07:30'],
    ['meet at 7.05', '07:05'],
    ['12:10 am check-out', '00:10'],
    ['dinner 8:00 p.m.', '20:00'],
    ['Room 1203', null],
    ['Flight AI 2430', null],
  ])('%s → %s', (text, time) => {
    expect(firstTime(text)).toBe(time);
  });
});

describe('programmeLine', () => {
  it('accepts "Day 03 -" and "day 3." prefixes', () => {
    expect(programmeLine('Day 03 - Fort', 3)).toBe('Fort');
    expect(programmeLine('day 3. Fort.', 3)).toBe('Fort');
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
  });
});
