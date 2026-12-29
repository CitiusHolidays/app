import type { StaffTripPlan } from '@citius/backend';

import { type PlanItem, planItems } from './plan-days';
import { planGroups, type PlanPack } from './plan-groups';

/**
 * A time typed as text is next only when it can be told for certain: a time that may be morning or
 * afternoon, or that ends a range, is claimed nowhere. Of a typed day it is never said that no time is left.
 */

const CLOCKS = [[7, 0], [9, 41], [11, 20], [13, 30], [23, 0]] as const;
const at = (hour: number, minute: number, date = 11) => new Date(2026, 11, date, hour, minute).getTime();
const OVER = /no times left/i;
const person = (batchId: string): PlanPack['roster'][number] => ({ batchId, batchLabel: batchId, callingStatus: '', guestType: '', id: `t_${batchId}`, name: batchId, passportStatus: '', phone: '', travelling: true, visaStatus: '' });
const pack = (itineraryText: string, extra: Partial<PlanPack> = {}): PlanPack => ({
  batches: [],
  contacts: [],
  roster: [],
  schedule: { itineraryText, proposalCode: '' },
  travelEndDate: '2026-12-12',
  travelStartDate: '2026-12-09',
  ...extra,
});
const noted = (note: string): Partial<PlanPack> => ({ contacts: [{ name: 'TM', note, role: 'Tour manager' }] });
const plan = (content: string, travelBatchId: string | null): StaffTripPlan => ({ content, groupCode: travelBatchId, title: 'Kashmir', travelBatchId, updatedAt: 1, version: 1 });
const COACHES = { batches: ['K01', 'K02'].map((id) => ({ id, label: id })), roster: [person('K01'), person('K02')] };
const row = (trip: PlanPack, now: number, id?: string) => {
  const { choices, day, picker } = planGroups(trip, now);
  const items = planItems({ choice: choices.find((each) => each.id === id) ?? choices[0]!, day, open: new Set(), picker: picker !== null }, trip, now);
  return { items, today: items.find((item): item is Extract<PlanItem, { kind: 'planToday' }> => item.kind === 'planToday')?.day };
};
/** The big line, its title, the bar and headcount's line, at each hour. */
const hours = (trip: PlanPack) =>
  CLOCKS.map(([hour, minute]) => {
    const { bar, headcount, today } = planGroups(trip, at(hour, minute));
    return [today!.big, today!.title, bar?.title ?? null, headcount.everyone?.text ?? null];
  });

function claimsNothing(trip: PlanPack, title = 'See Schedule for today') {
  for (const [hour, minute] of CLOCKS) {
    const { bar, choices, headcount, today } = planGroups(trip, at(hour, minute));
    expect(bar).toBeNull();
    expect(today).toMatchObject({ big: 'Day 3', bigNote: 'of 4', calm: true, footnote: null, heading: null, list: [], listCaption: null, others: [], title });
    expect(Object.values(headcount.byCoach).filter(Boolean)).toEqual([]);
    expect(headcount.everyone).toBeNull();
    expect(choices[0]!.today).toEqual([]);
  }
}
/** Another coach on a clear plan keeps its times; when they have passed, both are told where to look. */
function leavesTheOther(content: string) {
  const trip = pack('', { ...COACHES, plans: [plan('Day 3: 08:30 leave, 14:00 lunch', null), plan(content, 'K02')] });
  const now = planGroups(trip, at(9, 41));
  expect(now.bar!.title).toBe('14:00 for K01');
  expect(now.today!.others).toMatchObject([{ time: null, who: 'K02', words: 'See Schedule' }]);
  expect(now.headcount.byCoach).toMatchObject({ K01: { text: 'K01 next 14:00, in 4 h 19' }, K02: null });
  const late = planGroups(trip, at(23, 0));
  expect(late.today!.title).toBe('See Schedule for today');
  expect(late.today!.others).toEqual([]);
  expect(late.headcount).toEqual({ byCoach: { K01: null, K02: null }, everyone: null });
}

describe('no line for today', () => {
  const TIMED: [string, string][] = [
    ['no days at all', 'Conference week\n09:30 to 13:00 sessions\nLunch 1 pm'],
    ['one line without a day', '08:30 leave, 12:00 lunch'],
    ['other days only', 'Day 1: 19:00 dinner\nDay 2: Rest\nDay 4: 08:00 leave, 12:00 lunch'],
    ['other dates only', 'Day 1 (9 Dec): Arrive\nDay 3 (12 Dec): 08:00 leave, 12:00 lunch'],
    ['a time in words', 'Arrive, then lunch at noon every day'],
  ];
  it.each(TIMED)('with a time in the text, %s: nothing is claimed from it, and the note’s time is next until it has passed', (_name, text) => {
    claimsNothing(pack(text));
    for (const trip of [pack(text, noted('Lobby at 07:15')), pack(text, { ...COACHES, ...noted('Lobby at 07:15'), reportingNotes: [{ batchId: null, text: 'Lobby at 07:15' }] })]) {
      expect(hours(trip)).toEqual([['07:15', 'Lobby at 07:15', 'Next 07:15', 'Next 07:15, in 15 min'], ...CLOCKS.slice(1).map(() => ['Day 3', 'See Schedule for today', null, null])]);
    }
    leavesTheOther(text);
  });

  it('keeps the text on Trip as typed', () => {
    const { items, today } = row(pack(TIMED[0]![1]), at(11, 20));
    expect(items.find((item) => item.kind === 'planSummary')).toMatchObject({ text: TIMED[0]![1] });
    expect(today).toMatchObject({ stops: [], text: null });
  });

  it.each([['no text', ''], ['a text without a time', 'Arrive and rest.\nCarry a warm layer'], ['other days without a time', 'Day 1: Arrive\nDay 2: Rest']])('with %s, the note’s time is next until it has passed, and then as if there were no note', (_name, text) => {
    const without = hours(pack(text));
    expect(hours(pack(text, noted('Lobby at 10:15')))).toEqual([
      ['10:15', 'Lobby at 10:15', 'Next 10:15', 'Next 10:15, in 3 h 15'],
      ['10:15', 'Lobby at 10:15', 'Next 10:15', 'Next 10:15, in 34 min'],
      ...without.slice(2),
    ]);
    expect(JSON.stringify(without)).not.toMatch(OVER);
  });
});

describe('a day line without a time', () => {
  it('has the note’s time until it has passed, and then its own words', () => {
    const own = ['Day 3', 'City Palace', null, null];
    expect(hours(pack('Day 3: City Palace', noted('Lobby at 10:15')))).toEqual([['10:15', 'City Palace', 'Next 10:15', 'Next 10:15, in 3 h 15'], ['10:15', 'City Palace', 'Next 10:15', 'Next 10:15, in 34 min'], own, own, own]);
  });
  it('is never over for a coach whose own plan has it', () => leavesTheOther('Day 3: City Palace'));
  it('keeps its own words once the note’s time has passed, whatever tomorrow has', () => {
    const trip = pack('Day 3: City Palace\nDay 4: 08:00 leave, 12:00 lunch', noted('Lobby at 07:15'));
    expect(planGroups(trip, at(11, 20)).today).toMatchObject({ big: 'Day 3', title: 'City Palace' });
  });
});

describe('a time that may be morning or afternoon', () => {
  const DOUBTFUL = [
    '9:30 breakfast, 1:00 lunch', '8:00 leave', 'Bus 7.30, dinner', '9:30 to 1:00 session', '10:30 leave, 1:00 lunch', '12:00 lunch, 4:30 tea', '11:00 leave, 5:00 pm return', '9:00 am leave, 12:30 lunch', '9:30 am breakfast, 1:00 lunch',
    '9 am breakfast, 12:00 lunch', '09:30 am breakfast, 1:00 lunch', '10:00 – 2:00 workshop',
    // A 24-hour clock beside it does not help when the hour then runs backwards.
    '08:30 leave, 1:00 lunch', '20:00 dinner, 1:00 return',
    // A time the app does not read stands among those it does.
    '08:30 leave, lunch 1 pm', '08:30 leave, 12 noon lunch', '08:30 leave, 1300 hrs lunch', '08:30 leave, lunch at 1', '08:30 leave, lunch 1300', '08:30 leave, back by 1700 for dinner', '08:30 leave, 0930 breakfast', '08:30 leave, दोपहर भोजन', '10:30 p m dinner', '12:00 midnight flight',
  ];
  it.each(DOUBTFUL)('"%s" silences the day, and Trip has the line as typed', (line) => {
    const day = `Day 2: Rest\nDay 3: ${line}\nDay 4: 08:00 leave, 12:00 lunch`;
    claimsNothing(pack(day));
    claimsNothing(pack(day, noted('Lobby at 07:15')));
    claimsNothing(pack('', { ...COACHES, plans: [plan(day, null)] }));
    leavesTheOther(day);
    for (const [hour, minute] of CLOCKS) expect(row(pack(day), at(hour, minute)).today).toMatchObject({ stops: [], text: line });
  });

  it.each(DOUBTFUL)('"%s" is not read ahead the evening before', (line) => {
    const { headcount, today } = planGroups(pack(`Day 2: 09:00 Old city, 13:00 lunch\nDay 3: ${line}`), at(20, 0, 10));
    expect(JSON.stringify([today, headcount])).not.toContain('tomorrow');
  });

  it.each(['Lobby at 7:15', 'Lobby at 10:15, bus at 1:00', 'Lobby at 07:15, call 1 pm'])('is not taken from the note "%s"', (note) => {
    const words = hours(pack('Day 3: City Palace', noted(note)));
    expect(words).toEqual(CLOCKS.map(() => ['Day 3', 'City Palace', null, null]));
    expect(JSON.stringify(hours(pack('', noted(note))))).not.toMatch(OVER);
  });

  const CLEAR: [string, string[]][] = [
    ['07:30 bus', ['07:30']],
    ['08:30 leave, 12:00 lunch', ['08:30', '12:00']],
    ['9:30 leave, 14:00 lunch', ['09:30', '14:00']],
    ['9:30 am breakfast, 1:00 pm lunch', ['09:30', '13:00']],
    ['10:00 leave, 12:00 lunch', ['10:00', '12:00']],
    ['11:00 leave', ['11:00']],
    ['08:30 leave, 12:00 noon lunch, 20:00 dinner', ['08:30', '12:00', '20:00']],
    ['08:30 hrs leave, 12:00 hrs lunch', ['08:30', '12:00']],
    ['0:30 flight, 8:00 check-in', ['00:30', '08:00']],
    ['08:30 bus 2 leaves, 12:00 lunch for 40, 3 hours by road', ['08:30', '12:00']],
    ['08:30 flight AI 1427 or 6E 2134, 12:00 lunch in room 1203', ['08:30', '12:00']],
    ['08:30 climb to 1730 m, 2½ km on foot, 12:00 Festival 2026', ['08:30', '12:00']],
    ['08:30 leave at 2 gates, 12:00 lunch by 3 cooks', ['08:30', '12:00']],
    ['Amber Fort, bus 7:30 pm from the lobby', ['19:30']],
  ];
  it.each(CLEAR)('"%s" is clear: each time is next in its turn, and then where to look', (line, times) => {
    const trip = pack(`Day 3: ${line}`);
    for (const [hour, minute] of CLOCKS) {
      const now = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      const next = times.find((time) => time >= now);
      const { bar, today } = planGroups(trip, at(hour, minute));
      expect([today!.big, bar?.time ?? null]).toEqual(next ? [next, next] : ['Day 3', null]);
      if (!next) expect(today!.title).toBe('See Schedule for today');
    }
  });
});

describe('a time range on the day’s own line', () => {
  const RANGES = [
    '9:30 to 13:00 session', '9:30-13:00 session', '09:30 – 1:00 pm session', 'Session from 9:30 am till 13:00', '09:30 hrs to 13:00 hrs session', '09:30to13:00 session', '09:30—13:00 session', '09:30 UNTIL 13:00 session',
    '09:30  Upto  13:00 session', '09:30 up to 13:00 session', '08:30 leave, 10:00 - 12:00 museum, 14:00 lunch', '20:00 to 24:00 gala', 'Breakfast until 10:00, 11:00 shikara', 'Expo till 12:00', '09:30 session to 13:00',
    // These cannot be told from a range, so nothing is claimed.
    'Leave 08:30 - 14:00 lunch', 'Transfer to 10:15 gondola', '9 - 13:00 session',
  ];
  it.each(RANGES)('"%s" silences the day, and Trip has the line as typed', (line) => {
    const day = `Day 2: Rest\nDay 3: ${line}\nDay 4: 08:00 leave, 12:00 lunch`;
    claimsNothing(pack(day));
    claimsNothing(pack(day, noted('Lobby at 07:15')));
    claimsNothing(pack('', { ...COACHES, plans: [plan(day, null)] }));
    leavesTheOther(day);
    for (const [hour, minute] of CLOCKS) {
      expect(JSON.stringify(planGroups(pack(day), at(hour, minute)))).not.toMatch(OVER);
      expect(row(pack(day), at(hour, minute)).today).toMatchObject({ stops: [], text: line });
    }
  });

  it.each(RANGES)('"%s" is not read ahead the evening before', (line) => {
    const { headcount, today } = planGroups(pack(`Day 2: 09:00 Old city, 13:00 lunch\nDay 3: ${line}`), at(20, 0, 10));
    expect(JSON.stringify([today, headcount])).not.toContain('tomorrow');
  });

  it('is not taken from the note', () => {
    for (const note of ['Lobby 07:00 to 07:15', 'Lobby 10:00-10:15', 'Breakfast until 10:15']) expect(hours(pack('Day 3: City Palace', noted(note)))).toEqual(CLOCKS.map(() => ['Day 3', 'City Palace', null, null]));
  });

  /** Each with the times that are next in turn. These pass on the code before the rule too. */
  const NOT_RANGES: [string, string[]][] = [
    ['08:30 to Gulmarg', ['08:30']],
    ['08:30 - Leave', ['08:30']],
    ['08:30 – Leave, 14:00 – Lunch', ['08:30', '14:00']],
    ['08:30 Leave - 14:00 Lunch', ['08:30', '14:00']],
    ['Leave 08:30, reach 10:15', ['08:30', '10:15']],
    ['08:30 leave, 14:00 lunch', ['08:30', '14:00']],
    ['Flight DEL-SXR 07:30', ['07:30']],
    ['DEL - SXR - 07:30', ['07:30']],
    ['Bus 2 - 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
    ['Drive to Gulmarg 08:30, 14:00 lunch', ['08:30', '14:00']],
  ];
  it.each(NOT_RANGES)('"%s" is none: each time is next in its turn, and then where to look', (line, times) => {
    for (const [hour, minute] of CLOCKS) {
      const now = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      const next = times.find((time) => time >= now);
      const { bar, today } = planGroups(pack(`Day 3: ${line}`), at(hour, minute));
      expect([today!.big, bar?.time ?? null]).toEqual(next ? [next, next] : ['Day 3', null]);
      if (!next) expect(today!.title).toBe('See Schedule for today');
    }
  });

  it('leaves days from the new fields alone, with an end time of their own', () => {
    const stop = { endTime: '13:00', id: 's', mapPlace: null, meetingPoint: null, note: null, place: 'Session 09:30 to 13:00', time: '09:30' };
    const trip = pack('', { plans: [{ ...plan('Day 3: 09:30–13:00 Session', null), days: [{ date: '2026-12-11', day: 3, stops: [stop], title: null }] }] });
    expect(planGroups(trip, at(7, 0)).today).toMatchObject({ big: '09:30' });
    expect(row(trip, at(7, 0)).today!.stops).toMatchObject([{ endTime: '13:00', state: 'next', time: '09:30' }]);
    expect(planGroups(trip, at(11, 20)).today!.title).toBe('No times left today');
  });
});
