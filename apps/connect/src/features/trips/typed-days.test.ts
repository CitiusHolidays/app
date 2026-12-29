import type { StaffTripPlan } from '@citius/backend';

import { typedDays } from './day-plan';
import { planDays } from './plan-days';
import { planGroups, type PlanPack } from './plan-groups';

/**
 * A programme typed as text may hold a time the app does not read. So of such a day the app never says
 * that no time is left, or that nothing is timed, and never points to tomorrow: it says the next time it
 * reads for certain, and after the last one where to look. Days from the plan's own fields keep it all.
 */

/** Ways staff type a day: the times that are next in turn, and the day's own words when it has no time that is read. */
const FORMS: [name: string, day: string, times: string[], words?: string][] = [
  ['u1', 'Day 3: Gulmarg\n13h00 Lunch', [], 'Gulmarg'],
  ['u2', 'Day 3: Gulmarg\nLunch at one', [], 'Gulmarg'],
  ['u3', 'Day 3: 08:30 Leave\n> 1pm Lunch', []],
  ['u4', 'Day 3: 08:30 Leave\nLunch @1', []],
  ['u5', 'Day 3: 08:30 Leave\nLunch: I pm', ['08:30']],
  ['u6', 'Day 3: 08:30 Leave\nLunch around half-past one', []],
  ['u7', 'Day 3: 08:30 Leave\nLunch XIII hrs', ['08:30']],
  ['u8', 'Day 3: 08:30 Leave\nDinner in the evening', ['08:30']],
  ['u9', 'Day 3: 08:30 Leave\nLunch 一時', ['08:30']],
  ['u10', 'Day 3: 08:30 Leave\nSunset cruise, forenoon tea', ['08:30']],
  ['u11', 'Day 3: 08:30 Leave\n|13:00|Lunch|', []],
  ['u12', 'Day 3: 08:30 Leave\nगाला डिनर शाम को आठ बजे', []],
  ['o1', 'Day 3: 08:30 leave, lunch 13h00', ['08:30']],
  ['o2', 'Day 3: 08:30 leave, lunch at one', ['08:30']],
  ['o3', 'Day 3: 08:30 leave, lunch around 1', ['08:30']],
  ['o4', 'Day 3: 08:30 LEAVE, LUNCH AT 1300', []],
  ['o5', 'Day 3: 08:30 LEAVE, BACK BY 1700', []],
  ['o6', 'Day 3: 08:30 leave, dinner 8ish', ['08:30']],
  ['o7', 'Day 3: 08:30 leave, lunch 13-14', ['08:30']],
  ['o8', 'Day 3: 08:30 leave, lunch @ 13', []],
  ['o9', 'Day 3: 08:30 leave, lunch 13 hrs', ['08:30']],
  ['o10', 'Day 3: 08:30 leave, dinner at eight', ['08:30']],
  ['o11', 'Day 3: 08:30 leave, dinner 8-9 pm', []],
  ['o12', 'Day 3: 08:30 leave, lunch 13;00', ['08:30']],
  ['o13', 'Day 3: 08:30 leave, back by 5', []],
  ['o14', 'Day 3: 08:30 leave, back after 5', ['08:30']],
  ['o15', 'Day 3: 08:30 leave, dinner शाम आठ बजे', []],
  ['o16', 'Day 3: 08:30 leave, 1400h lunch', []],
  ['o17', 'Day 3: 08:30 leave, lunch 1p.', ['08:30']],
  ['n1', 'Day 3: 9 am breakfast, 1 pm lunch', [], '9 am breakfast, 1 pm lunch'],
  ['n2', 'Day 3: 0930 leave, 1300 lunch', [], '0930 leave, 1300 lunch'],
  ['n3', 'Day 3: Breakfast at 9, lunch at noon', [], 'Breakfast at 9, lunch at noon'],
  ['n4', 'Day 3: Leave 11 o’clock', [], 'Leave 11 o’clock'],
  ['b1', '- Day 3: 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b2', '• Day 3: 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b3', 'Day 3: 08:30 leave\nDay 3: 14:00 lunch', ['08:30']],
  ['b4', 'Day 3 (morning): 08:30 leave\nDay 3 (evening): 19:00 gala', ['08:30']],
  ['b5', 'Day 3 (11 Dec): 08:30 leave\nDay 3 (11 Dec): 14:00 lunch', ['08:30']],
  ['b6', 'Day 2-3: 09:00 workshop\nDay 3: 19:00 gala', ['09:00']],
  ['b7', 'Day 3 (Fri): 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b8', 'Day 3 - 11 Dec 2026 - 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b9', 'Day 03) 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b10', '1. Day 3: 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b11', '– Day 3: 08:30 leave, 14:00 lunch', []],
  ['b12', '**Day 3**: 08:30 leave, 14:00 lunch', []],
  ['b13', 'Day 3 Gulmarg 08:30 leave, 14:00 lunch', ['08:30', '14:00']],
  ['b14', 'Fri 11 Dec: 08:30 leave, 14:00 lunch', []],
  ['b15', 'Day three: 08:30 leave, 14:00 lunch', []],
  ['b16', 'Day 3 (11 Dec): Gulmarg\nDay 3: 08:30 leave', [], 'Gulmarg'],
  ['c1', 'Day 3: 08:30 leave, 1200 steps climb, 14:00 lunch', []],
  ['c2', 'Day 3: 08:30 leave for a 1500 year old temple, 14:00 lunch', []],
  ['c3', 'Day 3: 08:30 bus HR 26 1430 leaves, 14:00 lunch', []],
  ['c4', 'Day 3: 08:30 leave, 14:00 lunch at 3 Idiots cafe', ['08:30', '14:00']],
  ['c5', 'Day 3: 08:30 leave (Route 66 - 14:00 lunch)', ['08:30', '14:00']],
  ['c6', 'Day 3: 08:30 leave, 14:00 lunch\nWear one warm layer', []],
  ['c7', 'Day 3: 08:30 leave, 14:00 lunch\nHotel: Lalit, +91 194 250 1001', []],
  ['c8', 'Day 3: 08.30 am leave, 02.00 pm lunch', ['08:30', '14:00']],
  ['c9', 'Day 3: 08:30 leave, 14:00 lunch, room 214', ['08:30', '14:00']],
  ['c10', 'Day 3: 08:30 leave, 14:00 lunch, INR 1500 per head', []],];
const CLOCKS = [[7, 0], [9, 41], [11, 20], [13, 30], [23, 0]] as const;
const SEE = 'See Schedule for today';
const NEVER_SAID = /no times left|no timed stops|tomorrow/i;
const at = (hour: number, minute: number, date = 11) => new Date(2026, 11, date, hour, minute).getTime();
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
const typed = (content: string, travelBatchId: string | null): StaffTripPlan => ({ content, groupCode: travelBatchId, title: 'Kashmir', travelBatchId, updatedAt: 1, version: 1 });
const stop = (time: string, place: string) => ({ endTime: null, id: time, mapPlace: null, meetingPoint: null, note: null, place, time });
/** A plan from the new fields: 08:30 and 14:00 today, and 08:00 tomorrow when `ahead`. */
const fielded = (travelBatchId: string | null, ahead: boolean): StaffTripPlan => ({
  ...typed('', travelBatchId),
  days: [
    { date: '2026-12-11', day: 3, stops: [stop('08:30', 'Leave'), stop('14:00', 'Lunch')], title: null },
    ...(ahead ? [{ date: '2026-12-12', day: 4, stops: [stop('08:00', 'Fly home')], title: null }] : []),
  ],
});
const coaches = (...plans: StaffTripPlan[]) => pack('', { batches: ['K01', 'K02'].map((id) => ({ id, label: id })), plans, roster: [person('K01'), person('K02')] });
const among = (day: string, after = '') => `Day 1: Arrive\nDay 2: Rest\n${day}${after}`;
const TOMORROW = '\nDay 4: 08:00 leave, 12:00 lunch';
const nextAt = (times: readonly string[], hour: number, minute: number) => times.find((time) => time >= `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
/** Every word Today, the bar and headcount say. */
const said = ({ bar, headcount, today }: ReturnType<typeof planGroups>) => JSON.stringify([today, bar, headcount]);

describe.each(FORMS)('%s: %j', (_name, day, times, words = SEE) => {
  it.each([['with a time tomorrow', TOMORROW], ['on the last day', '']])('gives each time it reads in its turn, then its own words or where to look, %s', (_when, after) => {
    for (const trip of [pack(among(day, after)), coaches(typed(among(day, after), null))]) {
      for (const [hour, minute] of CLOCKS) {
        const result = planGroups(trip, at(hour, minute));
        const next = nextAt(times, hour, minute);
        expect([result.today!.big, result.bar?.time ?? null]).toEqual(next ? [next, next] : ['Day 3', null]);
        if (next) expect(result.headcount.everyone!.text).toMatch(`Next ${next}, in`);
        else expect([result.today!.title, result.headcount.everyone, ...Object.values(result.headcount.byCoach).filter(Boolean)]).toEqual([words, null]);
        expect(said(result)).not.toMatch(NEVER_SAID);
      }
    }
  });

  it('is told apart from a coach whose plan has the new fields, which keeps tomorrow and "No times left today"', () => {
    for (const ahead of [true, false]) {
      const { bar, headcount, today } = planGroups(coaches(fielded(null, ahead), typed(among(day, TOMORROW), 'K02')), at(23, 0));
      expect(bar).toBeNull();
      expect(headcount.byCoach.K02).toBeNull();
      expect(today!.listCaption).toBeNull();
      expect(today!.others).toContainEqual(expect.objectContaining({ who: 'K02', words: 'See Schedule' }));
      if (ahead) {
        expect(today).toMatchObject({ big: '08:00', bigNote: 'tomorrow', heading: 'Next for K01' });
        expect([headcount.byCoach.K01!.text, headcount.everyone!.text]).toEqual(['K01 next 08:00 tomorrow', '08:00 tomorrow for K01']);
      } else {
        expect(today).toMatchObject({ big: 'Day 3', heading: null, title: SEE });
        expect(today!.others).toContainEqual(expect.objectContaining({ who: 'K01', words: 'No times left today' }));
        expect([headcount.byCoach.K01!.text, headcount.everyone]).toEqual(['No times left for K01', null]);
      }
    }
  });
});

describe('several coaches', () => {
  const RUN = 'Day 3: 08:30 leave, 14:00 lunch';

  it('on typed plans that differ are told where to look, each and together', () => {
    const result = planGroups(coaches(typed(among(RUN, TOMORROW), null), typed(among('Day 3: 08:30 leave, 12:00 lunch', TOMORROW), 'K02')), at(13, 0));
    expect(result.bar!.title).toBe('14:00 for K01');
    expect(result.today!.others).toMatchObject([{ who: 'K02', words: 'See Schedule' }]);
    expect(result.headcount.byCoach.K02).toBeNull();
    const late = planGroups(coaches(typed(among(RUN, TOMORROW), null), typed(among('Day 3: City Palace', TOMORROW), 'K02')), at(23, 0));
    expect(late.today).toMatchObject({ big: 'Day 3', others: [], title: SEE });
    expect(late.headcount).toEqual({ byCoach: { K01: null, K02: null }, everyone: null });
    for (const each of [result, late]) expect(said(each)).not.toMatch(NEVER_SAID);
  });

  it('with the same stops, one plan of each kind: the finished list stands without "no times left" over it', () => {
    const { today } = planGroups(coaches(fielded(null, false), typed(RUN, 'K02')), at(23, 0));
    expect(today!.list.map(({ state, time }) => `${time} ${state}`)).toEqual(['08:30 done', '14:00 done']);
    expect(today).toMatchObject({ listCaption: null, title: SEE });
  });

  it('on the new fields alone keep every word', () => {
    const over = planGroups(coaches(fielded(null, false)), at(23, 0));
    expect(over.today).toMatchObject({ listCaption: 'Today, no times left', title: 'No times left today' });
    expect(planGroups(coaches(fielded(null, true)), at(23, 0)).headcount.everyone!.text).toBe('Next 08:00 tomorrow');
  });

  it('name one that travels today before one whose trip has ended', () => {
    const trip = coaches(typed(RUN, null), typed(RUN, 'K02'));
    const result = planGroups({ ...trip, batches: trip.batches.map((batch, index) => (index === 0 ? { ...batch, travelEndDate: '2026-12-10', travelStartDate: '2026-12-09' } : batch)) }, at(23, 0));
    expect(result.today!.others.map(({ who, words }) => `${who} ${words}`)).toEqual(['K02 See Schedule', 'K01 Ended 10 Dec']);
  });

  it('on typed plans, neither on its own days today: says when each travels, and never that no time is left', () => {
    const trip = coaches(typed(RUN, null), typed(RUN, 'K02'));
    const dates = [['2026-12-09', '2026-12-10'], ['2026-12-12', '2026-12-12']] as const;
    const result = planGroups({ ...trip, batches: trip.batches.map((batch, index) => ({ ...batch, travelEndDate: dates[index]![1], travelStartDate: dates[index]![0] })) }, at(9, 41));
    expect(result.today!.others.map(({ who, words }) => `${who} ${words}`).sort()).toEqual(['K01 Ended 10 Dec', 'K02 Starts 12 Dec']);
    expect(said(result)).not.toMatch(NEVER_SAID);
  });
});

it('says that nothing is timed only when there is no text at all', () => {
  const title = (text: string) => planGroups(pack(text), at(9, 41)).today!.title;
  expect(['', ' \n '].map(title)).toEqual(['No timed stops today', 'No timed stops today']);
  expect(['Arrive and rest.', 'Day 1: Arrive\nDay 4: 08:00 leave', 'Day 3:\nDay 4: 08:00 leave'].map(title)).toEqual([SEE, SEE, SEE]);
});

describe('a line separator (U+2028) at the end of a line', () => {
  const TEXT = 'Day 1: Arrive\nDay 2: Rest\u2028\nDay 3: 08:30 Leave, 10:15 Gondola\u2028\nDay 4: 09:00 Fly home';

  it('never shifts the days on Trip', () => {
    const { days } = planDays(planGroups(pack(TEXT), at(7, 0)).choices[0]!, pack(TEXT), at(7, 0));
    expect(days.map(({ key, stops, text }) => [key, text, stops.map(({ time }) => time)])).toEqual([['day-1', 'Arrive', []], ['day-2', 'Rest', []], ['day-3', null, ['08:30', '10:15']], ['day-4', '09:00 Fly home', []]]);
    expect(typedDays(TEXT).map(({ text }) => text)).toEqual(['Arrive', 'Rest', '08:30 Leave, 10:15 Gondola', '09:00 Fly home']);
  });

  it('leaves today its times, and the lines under a day as typed', () => {
    expect(planGroups(pack(TEXT), at(7, 0)).bar!.title).toBe('08:30 Leave');
    expect(typedDays('Day 3: Gulmarg\n  - Warm layer \nDay 4: Home')[0]!.text).toBe('Gulmarg\n  - Warm layer');
  });
});

/** More ways staff type a day, beside `FORMS`. */
const MORE = [
  'Day 3: Breakfast 8 am onwards, 10:30 am city tour, 7 pm dinner', 'Day 3: 08:30 LEAVE, LUNCH AT 1300, 17:00 RETURN', 'Day 3: 08:30 leave, lunch at one, 17:00 return', 'Day 3: Leisure', 'Day 3:', 'Day 3',
  '\tDay 3: 08:30 leave, 14:00 lunch  ', '· Day 3: 08:30 leave, 14:00 lunch', '* Day 3 (11 Dec): 08:30 leave, 14:00 lunch', '- - Day 3: 08:30 leave', 'Day 3: 08:30 leave, 14:00 lunch\u2028', '- Day 3: 08:30 leave, 14:00 lunch\u2029',
  'Day 3: 23:30 flight', 'Day 3: 00:15 flight, 14:00 lunch', 'Day 3 (12 Dec): 08:30 leave', 'Day 2-4: 09:00 workshop, 17:00 end', 'Conference week, all days 09:30', 'Day 3: 14:00 lunch, 08:30 leave',
  '- Day 3: Gulmarg\n10:15 Gondola', '• Day 3: 9 am breakfast', 'Day 3: Free morning; 14:30 shikara; dinner late', 'Day 3: 08:30 leave, 09:30 to 11 session, 17:00 return', 'Day 3: 08:30 leave, 2.30 hrs drive, 17:00 return',
];

it('never says that no time is left, or points to tomorrow, at any ten minutes of the day, however the day is typed', () => {
  const wrong: string[] = [];
  let read = 0;
  for (const day of [...FORMS.map(([, form]) => form), ...MORE]) {
    for (const after of [TOMORROW, '']) {
      const text = among(day, after);
      for (const trip of [pack(text), coaches(typed(text, null)), coaches(typed('Day 3: Rest', null), typed(text, 'K02'))]) {
        for (let minutes = 0; minutes < 24 * 60; minutes += 10) {
          read += 1;
          const words = said(planGroups(trip, at(0, minutes)));
          if (NEVER_SAID.test(words)) wrong.push(`${minutes} ${JSON.stringify(text)}: ${words}`);
        }
      }
    }
  }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect(read).toBe((FORMS.length + MORE.length) * 864);
});
