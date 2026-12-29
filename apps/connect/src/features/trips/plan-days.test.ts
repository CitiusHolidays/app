import type { PlanStop, StaffTripPlan } from '@citius/backend';

import type { TripPack } from '@/features/trip-pack/trip-pack';

import { dayWords, PAST_KEY, planDays, type PlanItem, planItems } from './plan-days';
import { planGroups, type PlanChoice, type PlanPack, TRIP_CHOICE } from './plan-groups';

/** Invented plans, on a phone at 11 December 2026, 09:41. */
const NOW = new Date(2026, 11, 11, 9, 41).getTime();
const stop = (time: string | null, place: string, extra: Partial<PlanStop> = {}): PlanStop => ({ endTime: null, id: `${time}-${place}`, mapPlace: null, meetingPoint: null, note: null, place, time, ...extra });
const plan = (extra: Partial<StaffTripPlan> = {}): StaffTripPlan => ({
  changeNote: 'Lunch moved to 13:00.',
  content: 'Generated text',
  days: [
    { date: '2026-12-09', day: 1, stops: [stop('14:00', 'Coaches from the airport')], title: 'Arrive in Srinagar' },
    { date: '2026-12-10', day: 2, stops: [], title: 'Old city' },
    { date: '2026-12-11', day: 3, stops: [stop('08:30', 'Leave'), stop(null, 'Photo stop'), stop('10:15', 'Gondola', { endTime: '12:00', meetingPoint: 'the gondola base', note: 'Carry a warm layer' })], title: 'Gulmarg' },
    { date: null, day: 4, stops: [stop(null, 'Breakfast'), stop('08:00', 'Leave for Pahalgam')], title: null },
  ],
  groupCode: null,
  title: 'Kashmir',
  travelBatchId: null,
  updatedAt: new Date(2026, 11, 10, 18, 40).getTime(),
  version: 1,
  ...extra,
});
const person = (batchId: string): TripPack['roster'][number] => ({ batchId, batchLabel: batchId, callingStatus: '', guestType: '', id: `t_${batchId}`, name: batchId, passportStatus: '', phone: '', travelling: true, visaStatus: '' });
const pack = (plans: StaffTripPlan[] | undefined, itineraryText = 'Day 1: Arrive.\nDay 2: Old city.\nDay 3: Gondola and lunch.\nDay 4: Fly home.'): PlanPack => ({
  batches: ['K01', 'K02'].map((id) => ({ id, label: id })),
  contacts: [],
  ...(plans && { plans }),
  roster: [person('K01'), person('K02')],
  schedule: { itineraryText, proposalCode: 'P-1' },
  travelEndDate: '2026-12-12',
  travelStartDate: '2026-12-09',
});
const view = (trip: PlanPack, at = 0, open: string[] = [], now = NOW) => {
  const { choices, day, picker } = planGroups(trip, now);
  return planItems({ choice: choices[at]!, day, open: new Set(open), picker: picker !== null }, trip, now);
};
const kinds = (items: PlanItem[]) => items.map((item) => item.key);
const find = <K extends PlanItem['kind']>(items: PlanItem[], kind: K) => items.find((item): item is Extract<PlanItem, { kind: K }> => item.kind === kind);

describe('a published plan', () => {
  it('has no picker and no group names with one plan for everyone, and opens on today', () => {
    const items = view(pack([plan()]));
    expect(kinds(items)).toEqual(['title', 'past', 'day-3', 'day-4']);
    expect(find(items, 'planTitle')).toMatchObject({ notes: ['Updated 10 Dec, 18:40. Lunch moved to 13:00.'], title: 'Day-by-day plan' });
  });

  it('leaves the title to stand with the picker over the rows when a group has its own plan, and starts with the notes', () => {
    const items = view(pack([plan(), plan({ changeNote: null, travelBatchId: 'K02' })]), 1);
    expect(kinds(items)).toEqual(['notes', 'past', 'day-3', 'day-4']);
    expect(find(items, 'planNotes')!.notes).toEqual(['Updated 10 Dec, 18:40.']);
  });

  it('marks what has passed and what is next, and leaves an untimed stop alone', () => {
    const { day } = find(view(pack([plan()])), 'planToday')!;
    expect(day.stops.map(({ place, state, time }) => [time, place, state])).toEqual([['08:30', 'Leave', 'done'], [null, 'Photo stop', null], ['10:15', 'Gondola', 'next']]);
    expect(day.stops[2]).toMatchObject({ details: ['Carry a warm layer', 'Meet at the gondola base'], endTime: '12:00' });
  });

  it('folds the days gone by into one quiet row, and opens them on a tap', () => {
    expect(find(view(pack([plan()])), 'planPast')).toMatchObject({ line: 'Days 1 and 2 · 9 to 10 Dec', open: false, title: 'Arrive in Srinagar, Old city' });
    expect(kinds(view(pack([plan()]), 0, [PAST_KEY]))).toEqual(['title', 'past', 'day-1', 'day-2', 'day-3', 'day-4']);
  });

  it('lists every day once the trip is over, with nothing left to fold them behind', () => {
    expect(kinds(view(pack([plan()]), 0, [], new Date(2026, 11, 20, 12).getTime()))).toEqual(['title', 'day-1', 'day-2', 'day-3', 'day-4']);
  });

  it('says a folded day’s first time, and its stops when it has no title', () => {
    const { days } = planDays(planGroups(pack([plan()]), NOW).choices[0]!, pack([plan()]), NOW);
    expect(dayWords(days[3]!, true)).toEqual({ line: 'Day 4 · Sat 12 Dec · from 08:00', title: 'Breakfast, Leave for Pahalgam' });
    // Open, the stops are listed under it and not said twice.
    expect(dayWords(days[3]!, false)).toEqual({ line: 'Day 4 · Sat 12 Dec', title: '' });
  });

  it('gives a day the same key in every plan, so choosing another keeps it in view', () => {
    const trip = pack([plan(), plan({ travelBatchId: 'K02' })]);
    expect(kinds(view(trip, 1))).toEqual(kinds(view(trip, 0)));
  });
});

describe('without a published plan', () => {
  it('says so over the proposal’s lines, under the day itself', () => {
    const items = view(pack([]));
    expect(find(items, 'planTitle')).toMatchObject({ notes: ['Operations has not published the day plan yet. These lines are from the proposal, P-1, and may change.'], title: 'Day 3 of 4' });
    expect(find(items, 'planToday')!.day).toMatchObject({ stops: [], text: 'Gondola and lunch.' });
    expect(find(items, 'planSource')).toBeUndefined();
  });

  it('never shows a group another group’s plan', () => {
    const items = view(pack([plan({ travelBatchId: 'K02' })]), 0);
    expect(find(items, 'planNotes')!.notes[0]).toMatch(/^Operations has not published a plan for K01 yet\./);
    expect(find(items, 'planToday')!.day.text).toBe('Gondola and lunch.');
  });

  it('with an older server shows the programme and its proposal, and claims nothing about a plan', () => {
    const items = view(pack(undefined));
    expect(find(items, 'planTitle')).toMatchObject({ notes: [], title: 'Day-by-day plan' });
    expect(find(items, 'planSource')).toMatchObject({ code: 'P-1' });
  });

  it('reads a line of timed stops as stops', () => {
    const items = view(pack(undefined, 'Day 3: 08:30 leave, 10:15 gondola\nDay 4: 08:00 leave, 12:00 lunch'));
    expect(find(items, 'planToday')!.day.stops.map(({ place, state, time }) => [time, place, state])).toEqual([['08:30', 'Leave', 'done'], ['10:15', 'Gondola', 'next']]);
    expect(find(items, 'planDay')).toMatchObject({ day: { text: null }, open: false });
  });

  it('counts the days from the travel dates when the text names none, and keeps the text', () => {
    const items = view(pack(undefined, 'Beach and temples.'));
    expect(find(items, 'planSummary')!.text).toBe('Beach and temples.');
    expect(items.filter((item) => item.kind === 'planToday' || item.kind === 'planDay')).toHaveLength(2);
  });

  it('says when there is nothing at all', () => {
    expect(kinds(view({ ...pack(undefined, ''), travelEndDate: '', travelStartDate: '' }))).toEqual(['title', 'empty', 'source']);
  });
});

/** The stops under Today on Trip, as the plan rules write them. */
const todayOnTrip = (choice: PlanChoice, trip: PlanPack, now: number) =>
  planDays(choice, trip, now).days.flatMap((day) => (day.state === 'current' ? day.stops.map(({ place, state, time }) => ({ place, state, time })) : []));

describe('which day is today, for every group', () => {
  const pad = (value: number) => String(value).padStart(2, '0');
  const iso = (date: number) => `2026-12-${pad(date)}`;
  // Every day has as many stops at other times and places, so a day taken for another cannot pass.
  const timesOf = (whose: string, day: number): [string | null, string][] => [
    [`06:${pad(day)}`, `${whose} breakfast ${day}`],
    [null, `${whose} photo ${day}`],
    [`10:${pad(day * 5)}`, `${whose} visit ${day}`],
    [`19:${pad(day)}`, `${whose} dinner ${day}`],
  ];
  type Form = 'dated' | 'mixed' | 'text' | 'text dated' | 'text range' | 'undated';
  const FORMS: Form[] = ['dated', 'undated', 'mixed', 'text', 'text dated', 'text range'];
  const planFor = (whose: string, first: number, form: Form): StaffTripPlan => {
    const days = [1, 2, 3, 4, 5];
    const written = (day: number, label = `Day ${day}`) => `${label}${form === 'text dated' ? ` (${iso(first + day - 1)})` : ''}: ${timesOf(whose, day).filter(([time]) => time).map(([time, place]) => `${time} ${place}`).join(', ')}.`;
    const content = form === 'text range' ? [written(1), written(2, 'Day 2-3'), written(4), written(5)].join('\n') : days.map((day) => written(day)).join('\n');
    return plan({
      content: `${content}`,
      days: form.startsWith('text')
        ? undefined
        : days.map((day) => ({ date: form === 'dated' || (form === 'mixed' && day % 2 === 0) ? iso(first + day - 1) : null, day, stops: timesOf(whose, day).map(([time, place]) => stop(time, place)), title: null })),
      travelBatchId: whose === 'Trip' ? null : whose,
    });
  };
  /** The trip is 9 to 15 December; a group's own first and last day, or none known. */
  const GROUP_DATES: ([number, number] | null)[] = [null, [9, 15], [11, 15], [12, 14], [9, 11], [10, 12]];
  const CLOCKS = [[0, 0], [6, 3], [9, 41], [10, 30], [23, 59]];

  it('has the same stops under Today as the plan rules, and the same next one, whatever the group’s days and the plan’s form', () => {
    let checked = 0;
    let marked = 0;
    const wrong: string[] = [];
    for (const dates of GROUP_DATES) {
      for (const tripForm of FORMS) {
        for (const ownForm of FORMS) {
          const base = pack([planFor('Trip', 9, tripForm), planFor('K02', dates?.[0] ?? 9, ownForm)]);
          const trip: PlanPack = {
            ...base,
            batches: [{ id: 'K01', label: 'K01' }, { id: 'K02', label: 'K02', ...(dates && { travelEndDate: iso(dates[1]), travelStartDate: iso(dates[0]) }) }],
            travelEndDate: '2026-12-15',
          };
          for (let date = 9; date <= 15; date += 1) {
            for (const [hour, minute] of CLOCKS) {
              const now = new Date(2026, 11, date, hour, minute).getTime();
              for (const choice of planGroups(trip, now).choices) {
                checked += 1;
                if (choice.today.some((each) => each.state === 'next')) marked += 1;
                const seen = JSON.stringify(todayOnTrip(choice, trip, now));
                const said = JSON.stringify(choice.today.map(({ place, state, time }) => ({ place, state, time })));
                if (seen !== said) wrong.push(`${choice.id} ${ownForm}, group ${dates}, ${date} Dec ${hour}:${minute}: ${seen} for ${said}`);
              }
            }
          }
        }
      }
    }
    expect(wrong.slice(0, 3)).toEqual([]);
    expect(checked).toBe(6 * 36 * 7 * 5 * 2);
    // The rules did have something to say in most of them.
    expect(marked).toBeGreaterThan(checked / 4);
  });

  it('counts a group’s undated days from its own first day, and matches a stop by what it is', () => {
    const own = plan({ days: [1, 2, 3].map((day) => ({ date: null, day, stops: [stop(`1${day}:00`, `Own day ${day}`)], title: null })), travelBatchId: 'K02' });
    const trip = { ...pack([plan(), own]), batches: [{ id: 'K01', label: 'K01' }, { id: 'K02', label: 'K02', travelEndDate: '2026-12-13', travelStartDate: '2026-12-11' }] };
    const choice = planGroups(trip, NOW).choices.find(({ id }) => id === 'K02')!;
    expect(todayOnTrip(choice, trip, NOW)).toEqual([{ place: 'Own day 1', state: 'next', time: '11:00' }]);
    // A day with as many stops as today's takes none of their marks.
    const other: PlanChoice = { ...choice, today: [{ place: 'Somewhere else', state: 'next', time: '11:00' }] };
    expect(todayOnTrip(other, trip, NOW)[0]!.state).not.toBe('next');
  });

  it('still knows today on a trip with no last day', () => {
    const undated = plan({ days: plan().days!.map((day) => ({ ...day, date: null })) });
    const trip = { ...pack([undated]), travelEndDate: '' };
    expect(planDays(planGroups(trip, NOW).choices[0]!, trip, NOW).days.map((day) => day.state)).toEqual(['done', 'done', 'current', 'upcoming']);
  });
});

describe('the proposal’s lines for a group with no plan', () => {
  const trip = pack([plan({ travelBatchId: 'K02' })], 'Day 3: 06:40 leave, 10:15 gondola, 13:00 lunch');
  it('shows a time gone by as gone, and calls none of them next', () => {
    const choice = planGroups(trip, NOW).choices.find(({ id }) => id === TRIP_CHOICE)!;
    expect(choice.today).toEqual([]);
    expect(todayOnTrip(choice, trip, NOW).map(({ state, time }) => [time, state])).toEqual([['06:40', 'done'], ['10:15', 'later'], ['13:00', 'later']]);
  });
});
