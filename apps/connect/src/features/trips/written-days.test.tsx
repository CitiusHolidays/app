import type { StaffTripPlan } from '@citius/backend';
import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';

import { planDays, type PlanItem, planItems } from './plan-days';
import { planGroups, type PlanPack } from './plan-groups';
import { PlanRow } from './trip-plan';

/**
 * A day typed over several lines. Nothing is read from the lines under the day's own, and when one of
 * them holds something like a time, no surface claims a time for that day: when in doubt, claim nothing.
 */

/** The reviewer's eighteen ways, as staff type them. */
const FORMS: [string, string][] = [
  ['A range with "to"', 'Day 3: Conference\n09:30 to 13:00 Conference\n14:00 Lunch'],
  ['A2 one "to" line', 'Day 3: Conference\n09:30 to 13:00 Conference'],
  ['B hours without minutes', 'Day 3: Gulmarg\n9 am Breakfast\n10:30 am Gondola\n1 pm Lunch\n4 pm Return'],
  ['C sentence time under a stop', 'Day 3: Gulmarg\n08:30 Coaches leave\nLunch at 13:00\n17:00 Return'],
  ['D dash bullets', 'Day 3: 08:30 Coaches leave\n– 10:15 Gondola\n– 13:00 Lunch'],
  ['E numbered', 'Day 3: 08:30 Coaches leave\n2. 10:15 Gondola\n3. 13:00 Lunch'],
  ['F hrs with dot, mixed', 'Day 3: Gulmarg\n08.30 hrs Coaches leave\n10:15 Gondola'],
  ['G hrs with colon', 'Day 3: Gulmarg\n08:30 hrs Coaches leave\n10:15 hrs Gondola'],
  ['H bare hrs', 'Day 3: Gulmarg\n08:30 Coaches leave\n1300 hrs Lunch\n1700 hrs Return'],
  ['I footer after last day', 'Day 3: Depart for home\n\nOffice hours\n09:30 to 18:00 every day'],
  ['J evening on 12 h', 'Day 3: Free day\n8:00 Gala dinner'],
  ['K until', 'Day 3: Srinagar\n08:30 Breakfast until 10:00\n11:00 Shikara'],
  ['L arrive', 'Day 3: Travel\n08:30 Leave, reach 10:15 Gulmarg\n13:00 Lunch'],
  ['M approx', 'Day 3: 08:30 Leave\nApprox. 10:15 Gondola\nETA 13:00 hotel'],
  ['N am/pm good', 'Day 3: Gulmarg\n8:30 am Leave\n1:00 pm Lunch\n5:00 pm Return'],
  ['O from-till', 'Day 3: Expo\n10:00 till 12:00 Expo\n13:00 Lunch'],
  ['P noon', 'Day 3: Gulmarg\n09:00 Leave\n12 noon Lunch\n16:00 Return'],
  ['Q tabs', 'Day 3: Gulmarg\n08:30\tLeave\n10:15\t|\tGondola'],
];
/** More ways of writing a time, each on the only line under a day whose own line has one that passes. */
const WAYS = [
  '9am breakfast', '10.30 gondola', '0930 breakfast', 'Lunch 13:00', 'Report by 8 hrs', 'LUNCH 12 NOON', 'Midnight checkout', 'Lunch at noon', 'Mid-day prayers', '8 o’clock dinner', "Dinner, eight o'clock", '5 baje chai',
  'Shaam paanch baje chai', 'रात ९ बजे भोजन', 'दोपहर का भोजन', 'आधी रात को वापसी', '٩:٣٠ breakfast', '९:३० नाश्ता', '１０：１５ gondola', '7ish dinner', 'Dinner @ 8', 'Meet at half past nine', 'Meet at nine', 'Quarter to six: tea', '10h15 gondola',
  "10'15 gondola", '10-15 gondola', '10;15 gondola', '2pm–4pm museum', '• 13:00 Lunch', '* 1 PM lunch', '- 13:00 Lunch', '(13:00) Lunch', '🕐 Lunch', 'Lunch – 13 00', 'T+4 hours: lunch', '⑨ breakfast', 'Lunch at fifteen hundred hours',
];
const CLOCKS = [[7, 0], [9, 41], [11, 20], [23, 0]] as const;
const at = (hour: number, minute: number, date = 11) => new Date(2026, 11, date, hour, minute).getTime();
const NEVER_SAID = /No times left|no times left|No timed stops/;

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
/** The day among others, with a time the day after that must not be read ahead as the next one. */
const among = (day: string) => `Day 1: Arrive\nDay 2: Rest\n${day}\nDay 4: 08:00 leave, 12:00 lunch`;
const manager = { name: 'TM', note: 'Lobby at 07:15', role: 'Tour manager' };
const plan = (content: string, travelBatchId: string | null): StaffTripPlan => ({ content, groupCode: travelBatchId, title: 'Kashmir', travelBatchId, updatedAt: 1, version: 1 });

/** Every word Today, the bar and headcount say. */
const said = (trip: PlanPack, now: number) => {
  const { bar, headcount, today } = planGroups(trip, now);
  return JSON.stringify([today, bar, headcount]);
};
const todayRow = (trip: PlanPack, now: number, id?: string) => {
  const { choices, day, picker } = planGroups(trip, now);
  const choice = choices.find((each) => each.id === id) ?? choices[0]!;
  return planItems({ choice, day, open: new Set(), picker: picker !== null }, trip, now).find((item): item is Extract<PlanItem, { kind: 'planToday' }> => item.kind === 'planToday')!;
};
/** What stands after "Day 3:", as typed. */
const typed = (day: string) => day.replace(/^Day 3: ?/, '');

function claimsNothing(trip: PlanPack, day: string) {
  for (const [hour, minute] of CLOCKS) {
    const now = at(hour, minute);
    const { bar, choices, headcount, today } = planGroups(trip, now);
    expect(bar).toBeNull();
    expect(today).toMatchObject({ big: 'Day 3', bigNote: 'of 4', calm: true, footnote: null, heading: null, list: [], listCaption: null, others: [] });
    expect(Object.values(headcount.byCoach).filter(Boolean)).toEqual([]);
    expect(headcount.everyone).toBeNull();
    expect(choices[0]!.today).toEqual([]);
    expect(said(trip, now)).not.toMatch(NEVER_SAID);
    // Not one clock time in any of their words, the day's own line included.
    expect(said(trip, now)).not.toMatch(/\d[:.]\d\d/);
    expect(todayRow(trip, now).day).toMatchObject({ stops: [], text: typed(day) });
  }
}

describe.each(FORMS)('%s', (_name, day) => {
  it('gives no time, and says none is left, on no surface at any hour; Trip has the text as typed', () => {
    claimsNothing(pack(among(day)), day);
  });
  it('is the same when it is the last day, or has the tour manager’s note', () => {
    claimsNothing(pack(`Day 1: Arrive\nDay 2: Rest\n${day}`), day);
    claimsNothing(pack(among(day), { contacts: [manager] }), day);
    claimsNothing(pack(among(day), { batches: [{ id: 'K01', label: 'K01' }], reportingNotes: [{ batchId: 'K01', text: 'Lobby at 07:15' }], roster: [person('K01')] }), day);
  });
  it('is the same for several coaches on one plan', () => {
    const coaches = { batches: ['K01', 'K02'].map((id) => ({ id, label: id })), roster: [person('K01'), person('K02')] };
    claimsNothing(pack(among(day), coaches), day);
    claimsNothing(pack('', { ...coaches, plans: [plan(among(day), null)] }), day);
  });
  it('leaves another coach’s own plan as it is, and says of its own coach only where to look', () => {
    const other = 'Day 3: 08:30 leave, 12:00 lunch';
    const trip = pack('', { batches: ['K01', 'K02'].map((id) => ({ id, label: id })), plans: [plan(other, null), plan(among(day), 'K02')], roster: [person('K01'), person('K02')] });
    const early = planGroups(trip, at(9, 41));
    expect(early.bar!.title).toBe('12:00 for K01');
    expect(early.today).toMatchObject({ big: '12:00', heading: 'Next for K01', others: [{ time: null, who: 'K02', words: 'See Schedule' }] });
    expect(early.headcount.byCoach.K01!.text).toBe('K01 next 12:00, in 2 h 19');
    expect(early.headcount.byCoach.K02).toBeNull();
    const late = planGroups(trip, at(23, 0));
    expect(late.bar).toBeNull();
    expect(late.today).toMatchObject({ big: 'Day 3', title: 'See Schedule for today' });
    expect(late.today!.others).toEqual([]);
    expect(late.headcount.byCoach).toEqual({ K01: null, K02: null });
    // Of everyone together nothing can be said.
    expect(late.headcount.everyone).toBeNull();
    expect(todayRow(trip, at(9, 41), 'K02').day).toMatchObject({ stops: [], text: typed(day) });
  });
  it('is not read ahead the evening before', () => {
    const tomorrow = pack(`Day 1: Arrive\nDay 2: 09:00 Old city, 13:00 lunch\n${day}`);
    const { headcount, today } = planGroups(tomorrow, at(20, 0, 10));
    expect(today).toMatchObject({ big: 'Day 2', title: 'See Schedule for today' });
    expect(JSON.stringify([today, headcount])).not.toContain('tomorrow');
  });
});

it.each(WAYS)('takes "%s" under the day for something like a time', (line) => {
  claimsNothing(pack(among(`Day 3: 08:30 Leave\n${line}`), { contacts: [manager] }), `Day 3: 08:30 Leave\n${line}`);
  claimsNothing(pack(among(`Day 3:\nGulmarg\n${line}`)), `Day 3:\nGulmarg\n${line}`.replace('Day 3:\n', 'Day 3: '));
});

it('keeps the day’s own words on Today while they hold no time, and says where to look when they do', () => {
  const title = (day: string) => planGroups(pack(among(day)), at(9, 41)).today!.title;
  expect(title('Day 3: Gulmarg\n10:15 Gondola')).toBe('Gulmarg');
  expect(title('Day 3: 08:30 Leave\n10:15 Gondola')).toBe('See Schedule for today');
  expect(title('Day 3:\n10:15 Gondola')).toBe('See Schedule for today');
});

it('finds the day however its line is written: by date, as part of a range, or behind a bullet', () => {
  for (const line of ['Day 9 (11 Dec): 08:30 Leave', 'Day 2-3: 08:30 Leave', '- Day 3: 08:30 Leave']) {
    expect(said(pack(`Day 1: Arrive\n${line}\n13:00 Lunch\nDay 4: Home`, { contacts: [manager] }), at(11, 20))).not.toMatch(/No times left|no times left|\d[:.]\d\d/);
  }
});

it('draws the typed text on Trip, line for line, with its bullets and empty lines', async () => {
  const day = 'Day 3: 08:30 Coaches leave\n- 10:15 Gondola\n\n  • 13:00 Lunch';
  await renderWithTheme(<PlanRow item={todayRow(pack(among(day)), at(11, 20))} onToggle={jest.fn()} />);
  expect(screen.getByText('08:30 Coaches leave\n- 10:15 Gondola\n\n  • 13:00 Lunch')).toBeOnTheScreen();
  expect(screen.queryByTestId('plan-stop')).toBeNull();
});

describe('unchanged', () => {
  const words = (trip: PlanPack, hour: number, minute: number) => {
    const { bar, headcount, today } = planGroups(trip, at(hour, minute));
    return [today!.big, today!.title, bar?.title ?? null, headcount.everyone?.text ?? null];
  };
  const runThen = (after: string) => [
    ['08:30', 'Leave', '08:30 Leave', 'Next 08:30, in 1 h 30'],
    ['12:00', 'Lunch', '12:00 Lunch', 'Next 12:00, in 2 h 19'],
    ['Day 3', after, null, null],
  ];
  const oneLine = runThen('See Schedule for today');
  const hours = (trip: PlanPack) => [words(trip, 7, 0), words(trip, 9, 41), words(trip, 23, 0)];

  it('a day typed on one line', () => {
    expect(hours(pack('Day 3: 08:30 leave, 12:00 lunch'))).toEqual(oneLine);
    expect(hours(pack('Day 1: Arrive\n\nDay 3: 08:30 leave, 12:00 lunch\n\nDay 4: Home'))).toEqual(oneLine);
    // Times under another day are that day's alone.
    expect(hours(pack('Day 2: Rest\n10:15 Spa\nDay 3: 08:30 leave, 12:00 lunch\nDay 4: Home\n09:00 Flight'))).toEqual(oneLine);
  });

  it('a day whose lines below hold no time', () => {
    const trip = pack('Day 3: 08:30 leave, 12:00 lunch\nCarry a warm layer\nMorning walk if dry\nThen home\nOffice hours apply\nLunch packets for all\nTennis and often golf');
    expect(hours(trip).map(([big, , bar, line]) => [big, bar, line])).toEqual(oneLine.map(([big, , bar, line]) => [big, bar, line]));
    expect(todayRow(trip, at(9, 41)).day.stops.map(({ time }) => time)).toEqual(['08:30', '12:00']);
    // With no time of its own, the tour manager's note still stands in.
    const noted = pack('Day 3: Gulmarg\nCarry a warm layer', { contacts: [manager] });
    expect(words(noted, 7, 0)[0]).toBe('07:15');
  });

  it('days from the day plan fields, whatever their generated text looks like', () => {
    const stop = (time: string, place: string) => ({ endTime: null, id: time, mapPlace: null, meetingPoint: null, note: '13:00 at the latest', place, time });
    const trip = pack('', { plans: [{ ...plan('Day 3: Gulmarg\n– 10:15 Gondola', null), days: [{ date: '2026-12-11', day: 3, stops: [stop('08:30', 'Leave'), stop('12:00', 'Lunch')], title: 'Gulmarg' }] }] });
    expect(hours(trip)).toEqual(runThen('No times left today'));
    expect(planDays(planGroups(trip, at(9, 41)).choices[0]!, trip, at(9, 41)).days[0]!.stops.map(({ state }) => state)).toEqual(['done', 'next']);
  });
});
