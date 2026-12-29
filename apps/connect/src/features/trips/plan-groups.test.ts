import type { PlanStop, StaffTripPlan, TourManagerRow } from '@citius/backend';

import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type RosterEntry } from '@/features/trip-pack/trip-pack';

import { dayPlan } from './day-plan';
import { NO_BUS_KEY, openChoice, planGroups, type PlanPack, TRIP_CHOICE } from './plan-groups';

/** The approved pictures' invented plans (design set R5-plan-pick), on a phone at 11 December 2026. */
type Row = [time: string | null, place: string];
interface Sample {
  tomorrow: string | null;
  today: Row[];
}
const day = (up: string, lunch: string): Row[] => [
  ['08:30', 'Coaches leave Srinagar'],
  [up, 'Gulmarg gondola to Kongdoori'],
  [lunch, 'Lunch in the meadow'],
  ['17:00', 'Back at the houseboats'],
];
const TRIP: Sample = { today: day('10:15', '13:00'), tomorrow: '08:00' };
const LATE: Sample = { today: day('11:00', '13:30'), tomorrow: '08:30' };
const UPDATED = new Date(2026, 11, 10, 18, 40).getTime();
const at = (clock: string, date = 11) => new Date(2026, 11, date, Number(clock.slice(0, 2)), Number(clock.slice(3))).getTime();
const MORNING = '09:41';
const EVENING = '18:20';

const stop = ([time, place]: Row, index: number): PlanStop => ({ endTime: null, id: `s_${index}`, mapPlace: null, meetingPoint: null, note: null, place, time });
const plan = (sample: Sample, batchId: string | null, extra: Partial<StaffTripPlan> = {}): StaffTripPlan => ({
  changeNote: null,
  content: `Plan of ${batchId ?? 'the trip'}`,
  days: [
    { date: '2026-12-11', day: 3, stops: sample.today.map(stop), title: 'Gulmarg' },
    { date: '2026-12-12', day: 4, stops: [stop([sample.tomorrow, 'Leave for Pahalgam'], 0)], title: null },
  ],
  groupCode: batchId,
  title: 'Kashmir',
  travelBatchId: batchId,
  updatedAt: UPDATED,
  version: 1,
  ...extra,
});
const person = (batchId: string, extra: Partial<RosterEntry> = {}): RosterEntry => ({
  batchId, batchLabel: batchId, callingStatus: '', guestType: '', id: `t_${batchId}`, name: `Name ${batchId}`, passportStatus: '', phone: '', travelling: true, visaStatus: '', ...extra,
});
const K = (...numbers: number[]) => numbers.map((number) => `K0${number}`);

interface Setup {
  groups?: string[];
  noBus?: boolean;
  own?: Record<string, Sample>;
  trip?: Sample | null;
}
function pack({ groups = K(1, 2, 3), noBus = false, own = {}, trip = TRIP }: Setup = {}): PlanPack {
  return {
    batches: groups.map((id) => ({ id, label: id })),
    contacts: [],
    plans: [...(trip ? [plan(trip, null)] : []), ...Object.entries(own).map(([id, sample]) => plan(sample, id))],
    roster: [...groups.map((id) => person(id)), ...(noBus ? [person('', { batchLabel: '' })] : [])],
    schedule: { itineraryText: 'Day 3: Gondola and lunch.', proposalCode: 'P-1' },
    travelEndDate: '2026-12-16',
    travelStartDate: '2026-12-09',
  };
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const EIGHT = K(1, 2, 3, 4, 5, 6, 7, 8);
const eightOwn = Object.fromEntries(EIGHT.map((id, i) => [id, { today: day(clock(615 + i * 15), clock(780 + i * 15)), tomorrow: clock(480 + i * 10) }]));
const SETS = {
  all: { own: { K01: TRIP, K02: LATE, K03: { today: day('11:45', '14:15'), tomorrow: '09:00' } } },
  eight: { groups: EIGHT, own: eightOwn },
  eightmix: { groups: EIGHT, own: Object.fromEntries(K(2, 3, 4, 6, 8).map((id, i) => [id, eightOwn[EIGHT[i + 1]!]!])) },
  eightone: { groups: EIGHT, own: { K02: LATE } },
  late: { own: { K02: { ...LATE, today: [...LATE.today, ['19:00', 'Shikara ride on Dal Lake'] as Row] } } },
  later: { own: { K02: { today: day('10:15', '13:30'), tomorrow: '08:00' } } },
  nil: { own: { K02: { ...LATE, tomorrow: null } }, trip: { ...TRIP, tomorrow: null } },
  none: { own: { K02: LATE }, trip: null },
  one: { own: { K02: LATE } },
  tom: { own: { K02: { today: TRIP.today, tomorrow: '08:30' } } },
} satisfies Record<string, Setup>;
type SetName = keyof typeof SETS;

const view = (name: SetName, time = MORNING) => planGroups(pack(SETS[name]), at(time));
const rows = (result: ReturnType<typeof planGroups>) => result.today!.others.map(({ time, who, words }) => [who, time, words].filter(Boolean).join(' | '));
const big = (result: ReturnType<typeof planGroups>) => {
  const { big: figure, bigNote, heading, title } = result.today!;
  return [heading, figure, bigNote, title];
};
const GONDOLA = 'Gulmarg gondola to Kongdoori';
const PAHALGAM = 'Leave for Pahalgam';

describe('the check of the approved pictures: every time names the right groups', () => {
  /** Reads names back from the words, and works out each group's next time from the sample alone. */
  const named = (words: string, all: string[]) => {
    if (/everyone/.test(words)) return all;
    const open = words.replace(/K0(\d) to K0(\d)/g, (_, from: string, to: string) => K(...Array.from({ length: Number(to) - Number(from) + 1 }, (_unused, i) => Number(from) + i)).join());
    return open.match(/K0\d/g) ?? [];
  };
  const nextFor = (setup: Setup, group: string, now: string) => {
    const sample = setup.own?.[group] ?? (setup.trip === undefined ? TRIP : setup.trip);
    if (!sample) return 'no plan';
    const today = sample.today.find(([time]) => time && time >= now)?.[0];
    return today ? `today ${today}` : sample.tomorrow ? `tomorrow ${sample.tomorrow}` : 'over';
  };
  const cases = (Object.keys(SETS) as SetName[]).flatMap((name) => [MORNING, '12:50', EVENING].map((now) => [name, now] as const));

  it.each(cases)('%s at %s', (name, now) => {
    const setup: Setup = SETS[name];
    const all = setup.groups ?? K(1, 2, 3);
    const nexts = all.map((group) => nextFor(setup, group, now));
    const of = (groups: string[]) => new Set(groups.map((group) => nexts[all.indexOf(group)]));
    const { bar, choices, headcount, today } = planGroups(pack(setup), at(now));

    // Today: the big time, then a line each, naming every group once.
    const seen: string[] = [];
    if (/:/.test(today!.big)) {
      const who = today!.heading ? named(today!.heading, all) : all;
      expect(of(who)).toEqual(new Set([`${today!.bigNote === 'tomorrow' ? 'tomorrow' : 'today'} ${today!.big}`]));
      seen.push(...who);
    } else expect(nexts.filter((next) => /\d/.test(next))).toEqual([]);
    for (const { time, who, words } of today!.others) {
      const groups = named(who, all);
      seen.push(...groups);
      const from = /from (\S+?)( tomorrow)?,/.exec(words);
      if (time) expect(of(groups)).toEqual(new Set([`${words.startsWith('Tomorrow') ? 'tomorrow' : 'today'} ${time}`]));
      else if (from) expect([...of(groups)].sort()[0]).toBe(`${from[2] ? 'tomorrow' : 'today'} ${from[1]}`);
      else expect(of(groups)).toEqual(new Set([words === 'No plan published yet' ? 'no plan' : 'over']));
    }
    if (seen.length > 0) expect(seen.sort()).toEqual(all);

    // The bar: the soonest time of today, and everyone who has it.
    const soonest = nexts.filter((next) => next.startsWith('today')).sort()[0];
    expect(bar ? `today ${bar.time}` : undefined).toBe(soonest);
    if (bar) expect(bar.named ? named(bar.title, all) : all).toEqual(all.filter((_, index) => nexts[index] === soonest));

    // Headcount: each coach's own time.
    all.forEach((group, index) => {
      const text = headcount.byCoach[group]?.text ?? '';
      const [when, time] = nexts[index]!.split(' ');
      if (!/\d/.test(nexts[index]!)) expect(text).not.toMatch(/\d:\d/);
      else expect([text.includes(time!), text.includes('tomorrow')]).toEqual([true, when === 'tomorrow']);
    });

    // Trip: every group is on one button, with its own stops.
    expect(choices.flatMap((choice) => named(choice.names ?? choice.label, all)).sort()).toEqual(all);
    for (const choice of choices) {
      for (const group of named(choice.names ?? choice.label, all)) {
        const sample = setup.own?.[group] ?? (setup.trip === undefined ? TRIP : setup.trip);
        expect(choice.today.map((entry) => entry.time)).toEqual((sample?.today ?? []).map(([time]) => time));
      }
    }
  });
});

describe('the 22 states of the check that are not drawn', () => {
  it.each<[string, SetName, string, unknown[], string[]]>([
    ['z1', 'all', EVENING, ['Next for K01', '08:00', 'tomorrow', PAHALGAM], [`K02 | 08:30 | Tomorrow · ${PAHALGAM}`, `K03 | 09:00 | Tomorrow · ${PAHALGAM}`]],
    ['z2', 'later', EVENING, ['Next for everyone', '08:00', 'tomorrow', PAHALGAM], []],
    ['z3', 'none', EVENING, ['Next for K02', '08:30', 'tomorrow', PAHALGAM], ['K01 and K03 | No plan published yet']],
    ['z4', 'eight', EVENING, ['Next for K01', '08:00', 'tomorrow', PAHALGAM], [`K02 | 08:10 | Tomorrow · ${PAHALGAM}`, `K03 | 08:20 | Tomorrow · ${PAHALGAM}`, `K04 | 08:30 | Tomorrow · ${PAHALGAM}`, 'K05 to K08 | from 08:40 tomorrow, see Schedule']],
    ['z5', 'eightmix', EVENING, ['Next for K01, K05, K07', '08:00', 'tomorrow', PAHALGAM], [`K02 | 08:10 | Tomorrow · ${PAHALGAM}`, `K03 | 08:20 | Tomorrow · ${PAHALGAM}`, `K04 | 08:30 | Tomorrow · ${PAHALGAM}`, 'K06 and K08 | from 08:40 tomorrow, see Schedule']],
    ['z6', 'eightone', EVENING, ['Next for K01, K03 to K08', '08:00', 'tomorrow', PAHALGAM], [`K02 | 08:30 | Tomorrow · ${PAHALGAM}`]],
    ['z7', 'tom', MORNING, [null, '10:15', 'in 34 min', GONDOLA], []],
    ['z8', 'eightone', MORNING, ['Next for K01, K03 to K08', '10:15', 'in 34 min', GONDOLA], [`K02 | 11:00 | ${GONDOLA}`]],
  ])('%s: Today, %s at %s', (_, name, now, first, others) => {
    const result = view(name, now);
    expect(big(result)).toEqual(first);
    expect(rows(result)).toEqual(others);
  });

  it('z9: Trip with eight coaches, three on the trip’s plan', () => {
    const { choices, picker } = view('eightmix');
    expect(choices.map((choice) => choice.label)).toEqual(['3 coaches', ...K(2, 3, 4, 6, 8)]);
    expect(choices[0]).toMatchObject({ names: 'K01, K05, K07', spoken: 'Plan for K01, K05, K07' });
    expect(choices[1]!.today.map((entry) => [entry.time, entry.state])).toEqual([['08:30', 'done'], ['10:30', 'next'], ['13:15', 'later'], ['17:00', 'later']]);
    expect(picker).toEqual({ perRow: 4, rows: 2 });
  });

  it.each<[string, SetName, string, string | null, string]>([
    ['z10', 'one', MORNING, null, '10:15 for K01 and K03'],
    ['z11', 'all', MORNING, 'K02', 'K02 next 11:00, in 1 h 19'],
    ['z12', 'none', MORNING, 'K01', 'No plan published for K01'],
    ['z13', 'later', MORNING, 'K02', 'Next 10:15, in 34 min'],
    ['z14', 'eightmix', MORNING, 'K02', 'K02 next 10:30, in 49 min'],
    ['z15', 'eightmix', MORNING, null, '10:15 for K01, K05, K07'],
    ['z16', 'one', '12:50', 'K01', 'K01 next 13:00, in 10 min'],
    ['z17', 'one', EVENING, 'K02', 'K02 next 08:30 tomorrow'],
    ['z18', 'one', EVENING, null, '08:00 tomorrow for K01 and K03'],
    ['z19', 'late', EVENING, 'K02', 'K02 next 19:00, in 40 min'],
    ['z21', 'later', EVENING, 'K02', 'Next 08:00 tomorrow'],
    ['z22', 'none', EVENING, 'K01', 'No plan published for K01'],
  ])('%s: headcount, %s at %s, %s', (_, name, now, coach, text) => {
    const { byCoach, everyone } = view(name, now).headcount;
    expect((coach ? byCoach[coach] : everyone)?.text).toBe(text);
  });

  it('z20: no line when nobody has a time left', () => {
    expect(view('nil', EVENING).headcount).toEqual({ byCoach: { K01: null, K02: null, K03: null }, everyone: null });
  });
});

describe('which buttons', () => {
  it('has no picker, and no added words, with one plan for all', () => {
    const { bar, choices, picker, today } = planGroups(pack(), at(MORNING));
    expect(picker).toBeNull();
    expect(choices.map((choice) => choice.id)).toEqual([TRIP_CHOICE]);
    expect(today).toMatchObject({ footnote: null, heading: null, others: [] });
    expect(bar!.title).toBe(`10:15 ${GONDOLA}`);
  });

  it('shows a manager with only K02 that plan, with nothing extra', () => {
    const { choices, picker, today } = planGroups(pack({ groups: ['K02'], own: { K02: LATE } }), at(MORNING));
    expect(picker).toBeNull();
    expect(choices.map((choice) => choice.id)).toEqual(['K02']);
    expect(today).toMatchObject({ big: '11:00', heading: null });
  });

  it('leaves out a plan nobody follows, and a group with nobody travelling', () => {
    const base = pack({ own: { K02: LATE } });
    expect(planGroups({ ...base, roster: base.roster.filter((entry) => entry.batchId !== 'K02') }, at(MORNING)).picker).toBeNull();
    expect(planGroups({ ...base, roster: base.roster.map((entry) => ({ ...entry, travelling: entry.batchId !== 'K02' })) }, at(MORNING)).picker).toBeNull();
  });

  it('puts people with no bus on the trip’s plan, named only when every group has its own', () => {
    expect(planGroups(pack({ ...SETS.one, noBus: true }), at(MORNING)).choices.map((choice) => choice.label)).toEqual(['K01 and K03', 'K02']);
    const { choices } = planGroups(pack({ ...SETS.all, noBus: true }), at(MORNING));
    expect(choices.map((choice) => [choice.id, choice.label, choice.spoken])).toEqual([
      [TRIP_CHOICE, 'No bus', 'Plan for people with no bus'], ['K01', 'K01', 'Plan for K01'], ['K02', 'K02', 'Plan for K02'], ['K03', 'K03', 'Plan for K03'],
    ]);
  });

  it('matches by Travel Batch, not by code', () => {
    const base = pack();
    const swapped = { ...base, plans: [plan(TRIP, null), plan(LATE, 'K02', { groupCode: 'K01' })] };
    expect(planGroups(swapped, at(MORNING)).choices.map((choice) => choice.label)).toEqual(['K01 and K03', 'K02']);
  });

  const relabel = (labels: string[]) => {
    const base = pack({ own: { K02: LATE } });
    return { ...base, batches: base.batches.map((batch, index) => ({ ...batch, label: labels[index]! })) };
  };
  it.each([
    [['Batch', 'K02', 'Batch'], ['Coach 1 and Coach 2', 'K02']],
    [['Red', 'Red', 'K03'], ['Coach 1 and K03', 'Coach 2']],
    [['', 'Coach 1', 'K03'], ['Coach 2 and K03', 'Coach 1']],
  ])('numbers groups without a name of their own: %j', (labels, expected) => {
    const result = planGroups(relabel(labels), at(MORNING));
    expect(result.choices.map((choice) => choice.label)).toEqual(expected);
    expect(result.today!.heading).toBe(`Next for ${expected[0]}`);
    expect(result.headcount.byCoach.K02!.text).toBe(`${expected[1]} next 11:00, in 1 h 19`);
  });

  it('keeps a group’s own plan when the batch list came down without it', () => {
    const base = pack({ own: { K02: LATE } });
    const result = planGroups({ ...base, batches: base.batches.filter((batch) => batch.id !== 'K02') }, at(MORNING));
    expect(rows(result)).toEqual([`K02 | 11:00 | ${GONDOLA}`]);
  });

  it('names up to two groups, counts more, and lays out one row up to four', () => {
    expect(view('eightone').choices.map((choice) => [choice.label, choice.names])).toEqual([['7 coaches', 'K01, K03 to K08'], ['K02', null]]);
    expect(view('eightone').picker).toEqual({ perRow: 2, rows: 1 });
    expect(view('eight').picker).toEqual({ perRow: 4, rows: 2 });
    expect(planGroups(pack({ ...SETS.all, noBus: true }), at(MORNING)).picker).toEqual({ perRow: 4, rows: 1 });
  });

  it('opens on the first, and keeps the last choice while it is offered', () => {
    const { choices } = view('one');
    expect(openChoice(choices, null)!.id).toBe(TRIP_CHOICE);
    expect(openChoice(choices, 'K02')!.id).toBe('K02');
    expect(openChoice(planGroups(pack(), at(MORNING)).choices, 'K02')!.id).toBe(TRIP_CHOICE);
  });

  it('says the plan is not published, with the proposal’s lines, and never another group’s plan', () => {
    const [first, second] = view('none').choices;
    expect(first).toMatchObject({
      notice: 'Operations has not published a plan for K01 and K03 yet. These lines are from the proposal, P-1, and may change.',
      plan: null, text: 'Day 3: Gondola and lunch.', today: [], updated: null,
    });
    expect(second).toMatchObject({ notice: null, updated: 'Updated 10 Dec, 18:40.' });
    // The server answers the proposal's text with a published plan when the manager has one group.
    const base = pack(SETS.none);
    const leaked = planGroups({ ...base, schedule: { ...base.schedule, itineraryText: 'Plan of K02' } }, at(MORNING)).choices[0]!;
    expect(leaked).toMatchObject({ notice: 'Operations has not published a plan for K01 and K03 yet.', text: null });
  });

  it('gives the date and the change note, whatever the versions', () => {
    const plans = [plan(TRIP, null, { changeNote: 'Lunch moved to 13:00.', version: 1 }), plan(LATE, 'K02', { version: 9 })];
    const result = planGroups({ ...pack(), plans }, at(MORNING));
    expect(result.choices[0]!.updated).toBe('Updated 10 Dec, 18:40. Lunch moved to 13:00.');
    expect(planGroups({ ...pack(), plans: [{ ...plans[0]!, version: 9 }, { ...plans[1]!, version: 1 }] }, at(MORNING)).today).toEqual(result.today);
  });
});

describe('what Today says', () => {
  it('keeps the approved page with one plan, morning and evening', () => {
    const morning = planGroups(pack(), at(MORNING)).today!;
    expect(morning).toMatchObject({ big: '10:15', bigNote: 'in 34 min', calm: false, listCaption: null, spoken: `Next: 10:15, in 34 minutes. ${GONDOLA}` });
    expect(morning.list.map((entry) => [entry.time, entry.state])).toEqual([['08:30', 'done'], ['13:00', 'later'], ['17:00', 'later']]);
    const evening = planGroups(pack(), at(EVENING)).today!;
    expect(evening).toMatchObject({ big: '08:00', bigNote: 'tomorrow', calm: true, listCaption: 'Today, no times left', title: PAHALGAM });
    expect(evening.list).toHaveLength(4);
  });

  it('Q2: names the soonest, drops the list, and lists the others', () => {
    const result = view('one');
    expect(big(result)).toEqual(['Next for K01 and K03', '10:15', 'in 34 min', GONDOLA]);
    expect(rows(result)).toEqual([`K02 | 11:00 | ${GONDOLA}`]);
    expect(result.today!.list).toEqual([]);
  });

  it('Q4: the same next but a different later', () => {
    const result = view('later');
    expect(big(result)[0]).toBe('Next for everyone');
    expect(result.today).toMatchObject({ footnote: 'Later times today differ by coach.', list: [], others: [] });
    expect(result.bar!.title).toBe('10:15 for everyone');
  });

  it('Q5: more than four others: three, then the rest by name', () => {
    expect(rows(view('eight'))).toEqual([`K02 | 10:30 | ${GONDOLA}`, `K03 | 10:45 | ${GONDOLA}`, `K04 | 11:00 | ${GONDOLA}`, 'K05 to K08 | from 11:15, see Schedule']);
    expect(rows(planGroups(pack({ groups: K(1, 2, 3, 4, 5), own: Object.fromEntries(K(1, 2, 3, 4, 5).map((id) => [id, eightOwn[id]!])) }), at(MORNING)))).toHaveLength(4);
  });

  it('says today or tomorrow when the rest starts on two days, and never folds a group without a time', () => {
    const own: Record<string, Sample> = Object.fromEntries(K(1, 2, 3, 4, 5).map((id) => [id, eightOwn[id]!]));
    own.K06 = { today: [['08:00', 'Early walk']], tomorrow: '07:00' };
    own.K07 = { today: [['08:00', 'Early walk']], tomorrow: null };
    const result = planGroups(pack({ groups: EIGHT, own, trip: null }), at(MORNING));
    expect(rows(result).slice(3)).toEqual(['K05 and K06 | today or tomorrow, see Schedule', 'K07 | No times left today', 'K08 | No plan published yet']);
  });

  it('E1, E2, E3: the evening depends on tomorrow too', () => {
    const e1 = view('tom', EVENING);
    expect(big(e1)).toEqual(['Next for K01 and K03', '08:00', 'tomorrow', PAHALGAM]);
    expect(e1.today).toMatchObject({ listCaption: 'Today, no times left' });
    expect(e1.today!.list).toHaveLength(4);
    expect(view('one', EVENING).today).toMatchObject({ list: [], listCaption: null });
    const e3 = view('late', EVENING);
    expect(big(e3)).toEqual(['Next for K02', '19:00', 'in 40 min', 'Shikara ride on Dal Lake']);
    expect(rows(e3)).toEqual([`K01 and K03 | 08:00 | Tomorrow · ${PAHALGAM}`]);
  });

  it('keeps the same time and place on two days apart', () => {
    const today: Sample = { today: [['10:15', PAHALGAM]], tomorrow: null };
    const result = planGroups(pack({ own: { K02: { today: [['08:00', 'Early walk']], tomorrow: '10:15' } }, trip: today }), at(MORNING));
    expect(big(result)).toEqual(['Next for K01 and K03', '10:15', 'in 34 min', PAHALGAM]);
    expect(rows(result)).toEqual([`K02 | 10:15 | Tomorrow · ${PAHALGAM}`]);
    expect(result.bar!.title).toBe('10:15 for K01 and K03');
  });

  it('E4: nothing left and nothing tomorrow', () => {
    const result = view('nil', EVENING);
    expect(big(result)).toEqual([null, 'Day 3', 'of 8', 'No times left today']);
    expect(result.today).toMatchObject({ calm: true, others: [], spoken: 'Day 3 of 8. No times left today' });
    expect(result.bar).toBeNull();
  });

  it('names every group when none has a time, some for want of a plan', () => {
    const result = planGroups(pack({ own: { K02: { ...LATE, tomorrow: null } }, trip: null }), at(EVENING));
    expect(big(result)).toEqual([null, 'Day 3', 'of 8', 'No times left today']);
    expect(rows(result)).toEqual(['K02 | No times left today', 'K01 and K03 | No plan published yet']);
    expect(result.headcount.everyone!.text).toBe('No times left today');
    expect(result.headcount.byCoach.K02!.text).toBe('No times left for K02');
  });

  it('gives people with no bus their own line, last among equal times', () => {
    const result = planGroups(pack({ ...SETS.all, noBus: true }), at(MORNING));
    expect(big(result)[0]).toBe('Next for K01');
    expect(rows(result)).toEqual([`With no bus | 10:15 | ${GONDOLA}`, `K02 | 11:00 | ${GONDOLA}`, `K03 | 11:45 | ${GONDOLA}`]);
    expect(result.bar!.title).toBe('10:15 for K01 and people with no bus');
    expect(result.headcount.byCoach[NO_BUS_KEY]!.text).toBe('With no bus, next 10:15, in 34 min');
    const first = planGroups(pack({ groups: K(1, 2), noBus: true, own: { K01: LATE, K02: LATE } }), at(MORNING));
    expect(big(first)[0]).toBe('Next for people with no bus');
    expect(rows(first)).toEqual([`K01 and K02 | 11:00 | ${GONDOLA}`]);
  });

  it('says everyone when people with no bus have the same day as the rest', () => {
    const result = planGroups(pack({ groups: K(1, 2), noBus: true, own: { K01: TRIP, K02: TRIP } }), at(MORNING));
    expect(result.today).toMatchObject({ heading: null, others: [] });
    expect(result.headcount.byCoach[NO_BUS_KEY]!.text).toBe('Next 10:15, in 34 min');
  });
});

describe('a stop with no time', () => {
  const walk: Row = [null, 'Walk by the lake'];
  it('is never next, keeps its place with no time, and says nothing about having passed', () => {
    const result = planGroups(pack({ trip: { ...TRIP, today: [TRIP.today[0]!, walk, ...TRIP.today.slice(1)] } }), at(MORNING));
    expect(result.today!.big).toBe('10:15');
    expect(result.choices[0]!.today[1]).toEqual({ place: 'Walk by the lake', state: null, time: null });
  });

  it('counts when today’s lists are compared', () => {
    const result = planGroups(pack({ own: { K02: { ...TRIP, today: [...TRIP.today, walk] } } }), at(MORNING));
    expect(result.today).toMatchObject({ footnote: null, heading: 'Next for everyone', list: [] });
  });

  it('leaves a group whose day has no times with tomorrow’s first', () => {
    expect(rows(planGroups(pack({ own: { K02: { today: [walk], tomorrow: '08:30' } } }), at(MORNING)))).toEqual([`K02 | 08:30 | Tomorrow · ${PAHALGAM}`]);
  });

  it('shows the day’s title when nothing is timed today or tomorrow for anyone', () => {
    const result = planGroups(pack({ trip: { today: [walk], tomorrow: null } }), at(MORNING));
    expect(big(result)).toEqual([null, 'Day 3', 'of 8', 'Gulmarg']);
    expect(result.today).toMatchObject({ list: [{ place: 'Walk by the lake', state: null, time: null }], listCaption: null });
  });

  describe('on a published day with no title and no times (approved picture A3)', () => {
    const MORNING_OUT: Row = [null, 'Shikara morning, free afternoon'];
    const untitled = (today: Row[], own?: Row[]): PlanPack => {
      const base = pack({ own: own ? { K02: { today: own, tomorrow: null } } : {}, trip: { today, tomorrow: null } });
      return { ...base, plans: base.plans!.map((entry) => ({ ...entry, days: entry.days!.map((sent) => ({ ...sent, title: null })) })) };
    };

    it('takes the one stop as the title, not listed again, as the old server’s text does', () => {
      const published = planGroups(untitled([MORNING_OUT]), at(MORNING)).today!;
      expect(published).toMatchObject({ big: 'Day 3', bigNote: 'of 8', list: [], listCaption: null, spoken: `Day 3 of 8. ${MORNING_OUT[1]}`, title: MORNING_OUT[1] });
      const { plans: _plans, ...older } = pack();
      expect(planGroups({ ...older, schedule: { itineraryText: `Day 3: ${MORNING_OUT[1]}.`, proposalCode: '' } }, at(MORNING)).today).toEqual(published);
    });

    it('takes the first of several as the title and lists the rest', () => {
      const { list, title } = planGroups(untitled([MORNING_OUT, walk]), at(MORNING)).today!;
      expect([title, list]).toEqual([MORNING_OUT[1], [{ place: 'Walk by the lake', state: null, time: null }]]);
    });

    it('does the same when two plans have the same day, and not when they differ', () => {
      expect(planGroups(untitled([MORNING_OUT], [MORNING_OUT]), at(MORNING)).today).toMatchObject({ list: [], title: MORNING_OUT[1] });
      expect(planGroups(untitled([MORNING_OUT], [walk]), at(MORNING)).today).toMatchObject({ list: [], title: 'No times left today' });
    });

    it('says that nothing is timed only when the day has no stops either', () => {
      expect(planGroups(untitled([]), at(MORNING)).today).toMatchObject({ list: [], title: 'No timed stops today' });
    });
  });
});

describe('the rules from look round 2', () => {
  it('gives the bar a number for when the names do not fit, while the page has the names', () => {
    const setup = { groups: EIGHT, own: Object.fromEntries(K(2, 4, 6).map((id) => [id, LATE])) };
    const { bar, today } = planGroups(pack(setup), at(MORNING));
    expect(bar).toMatchObject({ named: true, rest: 'for K01, K03, K05, K07, K08', restShort: 'for 5 coaches', time: '10:15' });
    expect(today!.heading).toBe('Next for K01, K03, K05, K07, K08');
    expect(planGroups(pack({ ...SETS.all, noBus: true }), at(MORNING)).bar!.restShort).toBe('for 2 groups');
  });

  it('names every group with the bar’s time when the places differ, and Today lists each place', () => {
    const other: Sample = { ...TRIP, today: TRIP.today.map(([time, place]) => [time, time === '10:15' ? 'Skiing lesson' : place]) };
    const everyone = planGroups(pack({ own: { K02: other } }), at(MORNING));
    expect(everyone.bar).toMatchObject({ restShort: null, spoken: `10:15 for everyone, ${GONDOLA} for K01 and K03, Skiing lesson for K02`, title: '10:15 for everyone' });
    expect(big(everyone)).toEqual(['Next for K01 and K03', '10:15', 'in 34 min', GONDOLA]);
    expect(rows(everyone)).toEqual(['K02 | 10:15 | Skiing lesson']);
    expect(everyone.headcount.everyone!.text).toBe('Next 10:15, in 34 min');
    const some = planGroups(pack({ own: { K02: other, K03: LATE } }), at(MORNING));
    expect(some.bar!.title).toBe('10:15 for K01 and K02');
    expect(some.headcount.everyone!.text).toBe('10:15 for K01 and K02');
  });

  it('reads whole hours as "in 3 h"', () => {
    const result = view('one', '08:00');
    expect(result.today!.bigNote).toBe('in 30 min');
    const three = planGroups(pack({ own: { K02: { ...LATE, today: [['11:00', 'Gondola']] } } }), at('08:00'));
    expect(three.headcount.byCoach.K02).toEqual({ spoken: 'K02 next 11:00, in 3 hours', text: 'K02 next 11:00, in 3 h' });
  });

  it('keeps the place in the bar’s spoken label', () => {
    expect(view('one').bar!.spoken).toBe(`10:15 for K01 and K03, ${GONDOLA}`);
  });
});

describe('a server or a saved trip without plans', () => {
  const text = (itineraryText: string, note?: string): PlanPack => {
    const { plans: _plans, ...base } = pack();
    return { ...base, contacts: note ? [{ name: 'TM', note, role: 'Tour manager' }] : [], schedule: { itineraryText, proposalCode: 'P-1' } };
  };
  const RUN = 'Day 3 (2026-12-11): 08:30 Coaches leave Srinagar. 10:15 Gulmarg gondola to Kongdoori.\nDay 4 (2026-12-12): 08:00 Leave for Pahalgam. 13:00 Lunch.';

  it('reads the same times as day-plan does today', () => {
    for (const [itinerary, note] of [[RUN], ['Day 3: Amber Fort, bus 7:30 pm, tea 16:00'], ['Day 3: City Palace.', 'Lobby at 10:15'], ['Arrive and rest.']] as const) {
      const source = text(itinerary, note);
      const { choices, picker, today } = planGroups(source, at(MORNING));
      const now = dayPlan(source, at(MORNING));
      expect(choices[0]).toMatchObject({ notice: null, plan: null, text: itinerary, updated: null });
      expect(choices[0]!.today.map((entry) => entry.time)).toEqual(now.times);
      expect(today!.big).toBe(now.times.find((time) => time >= MORNING) ?? 'Day 3');
      expect(picker).toBeNull();
    }
  });

  it('shows the reporting note on a day the programme does not name', () => {
    expect(planGroups(text('Arrive and rest.', 'Wait at gate 2'), at(MORNING)).today!.title).toBe('Wait at gate 2');
    expect(planGroups(text('Arrive and rest.'), at(MORNING)).today!.title).toBe('See Schedule for today');
  });

  it('names the stop from a run, and says only "Next" when the line is free text', () => {
    expect(planGroups(text(RUN), at(MORNING)).bar!.title).toBe(`10:15 ${GONDOLA}`);
    const free = planGroups(text('Day 3: Amber Fort, bus 7:30 pm'), at(MORNING));
    expect(free.bar).toMatchObject({ rest: null, spoken: 'Next 19:30', title: 'Next 19:30' });
    expect(free.today).toMatchObject({ list: [], title: 'Amber Fort, bus 7:30 pm' });
  });

  it('says where to look after the last time, never tomorrow’s first or the reporting note’s', () => {
    expect(big(planGroups(text(RUN), at(EVENING)))).toEqual([null, 'Day 3', 'of 8', 'See Schedule for today']);
    expect(big(planGroups(text('Day 3: Fort.\nDay 4: Lake.', 'Lobby at 07:15'), at(EVENING)))).toEqual([null, 'Day 3', 'of 8', 'Fort']);
  });

  it('reads an empty list of plans the same way, and says that none is published', () => {
    const result = planGroups({ ...text(RUN), plans: [] }, at(MORNING));
    expect(result.today).toEqual(planGroups(text(RUN), at(MORNING)).today);
    expect(result.choices[0]!.notice).toBe('Operations has not published the day plan yet. These lines are from the proposal, P-1, and may change.');
  });

  it('reads the text of plans that have no days, for each group', () => {
    const plans = [plan(TRIP, null, { content: RUN, days: undefined }), plan(LATE, 'K02', { content: RUN.replace('10:15', '11:00'), days: undefined })];
    expect(rows(planGroups({ ...text(RUN), plans }, at(MORNING)))).toEqual([`K02 | 11:00 | ${GONDOLA}`]);
  });
});

describe('days', () => {
  it('says nothing about times when the trip is not on today, but keeps the plans', () => {
    const result = planGroups(pack(SETS.one), at(MORNING, 5));
    expect(result).toMatchObject({ bar: null, day: null, headcount: { byCoach: {}, everyone: null }, today: null });
    expect(result.choices).toHaveLength(2);
  });

  it('finds a day without a date by its number, and never takes a dated day for another date', () => {
    const base = pack();
    const days = plan(TRIP, null).days!;
    const undated = { ...base, plans: [plan(TRIP, null, { days: days.map((entry) => ({ ...entry, date: null })) })] };
    expect(planGroups(undated, at(MORNING)).today!.big).toBe('10:15');
    const moved = { ...base, plans: [plan(TRIP, null, { days: days.map((entry) => ({ ...entry, date: '2026-12-14' })) })] };
    expect(planGroups(moved, at(MORNING)).today!.big).toBe('Day 3');
  });

  it('counts a stop due this minute as next, and takes the earliest when stops are out of order', () => {
    expect(planGroups(pack(), at('10:15') + 30_000).today).toMatchObject({ big: '10:15', bigNote: 'now' });
    expect(planGroups(pack({ trip: { ...TRIP, today: [...TRIP.today].reverse() } }), at(MORNING)).today!.big).toBe('10:15');
  });
});

describe('whose reporting note it is', () => {
  const manager = (name: string, travelBatchId: string | null, reportingInstructions: string): TourManagerRow => ({
    ...tourManagers[0]!, id: `tm_${name}_${travelBatchId}`, name, phone: '', reportingInstructions, travelBatchId,
  });
  const LINE = 'Day 1: Arrive.\nDay 2: City Palace.';
  /** The repo's own two coaches, Bus 1 and Bus 2, on day 2 at 06:30, through the real pack. */
  const now = new Date(2026, 10, 6, 6, 30).getTime();
  const tripText: StaffTripPlan = plan(TRIP, null, { content: LINE, days: undefined });
  const built = (managers: TourManagerRow[], { itinerary = LINE, plans }: { itinerary?: string; plans?: StaffTripPlan[] } = {}) =>
    buildTripPack({
      batches,
      commandCenter: { ...commandCenter, proposal: { itinerarySummary: itinerary, proposalCode: 'P' }, ...(plans && { plans }) },
      complete: true, savedAt: now, tourManagers: managers, travellers,
    });
  const DIFFERENT = [manager('Two', 'tb_2', 'Lobby at 07:15'), manager('One', 'tb_1', 'Lobby at 09:00')];
  const SAME = [manager('Two', 'tb_2', 'Lobby at 07:15'), manager('One', 'tb_1', 'Lobby at 07:15')];
  const noTime = (pack: PlanPack) => {
    const { bar, headcount, today } = planGroups(pack, now);
    expect(bar).toBeNull();
    expect(today).toMatchObject({ big: 'Day 2', heading: null });
    expect(JSON.stringify(headcount)).not.toMatch(/\d:\d/);
    expect(dayPlan(pack, now).times).toEqual([]);
  };
  const saved = (pack: PlanPack): PlanPack => ({ ...pack, reportingNotes: undefined });

  describe.each([['without plans', undefined], ['with one plan for all, as text', [tripText]]])('%s', (_, plans) => {
    it('gives no time to anyone when two coaches’ managers have different notes', () => {
      noTime(built(DIFFERENT, { plans }));
      noTime(saved(built(DIFFERENT, { plans })));
    });

    it('gives the time when every coach has the same note, or the note is for the whole trip', () => {
      for (const managers of [SAME, [manager('All', null, 'Lobby at 07:15')]]) {
        for (const pack of [built(managers, { plans }), saved(built(managers, { plans }))]) {
          const { bar, headcount, today } = planGroups(pack, now);
          expect([bar!.title, today!.big, headcount.byCoach.tb_1!.text]).toEqual(['Next 07:15', '07:15', 'Next 07:15, in 45 min']);
        }
      }
    });
  });

  it('gives no time when only one coach has a note, or a coach has two', () => {
    noTime(built([DIFFERENT[0]!, manager('One', 'tb_1', '')]));
    noTime(built([...SAME, manager('Extra', 'tb_1', 'Lobby at 07:40')]));
  });

  it('gives no time when some people have no bus and the note is for the coaches', () => {
    const loose = (pack: PlanPack): PlanPack => ({ ...pack, roster: [...pack.roster, person('', { batchLabel: '' })] });
    noTime(loose(built(SAME)));
    expect(planGroups(loose(built([manager('All', null, 'Lobby at 07:15')])), now).bar!.title).toBe('Next 07:15');
  });

  it('knows one manager’s notes for two coaches apart, but not in a trip saved without them', () => {
    const one = (first: string, second: string) => built([manager('One', 'tb_1', first), manager('One', 'tb_2', second)]);
    noTime(one('Lobby at 09:00', 'Lobby at 07:15'));
    noTime(one('Lobby at 09:00', ''));
    expect(planGroups(one('Lobby at 09:00', 'Lobby at 09:00'), now).bar!.title).toBe('Next 09:00');
    noTime(saved(one('Lobby at 09:00', 'Lobby at 07:15')));
    expect(dayPlan(saved(one('Lobby at 09:00', 'Lobby at 09:00')), now)).toMatchObject({ note: null, times: [] });
  });

  it('says whose words they are when the day has no line, and leaves other managers’ notes out', () => {
    const title = (pack: PlanPack) => planGroups(pack, now).today!.title;
    const itinerary = 'Arrive and rest.';
    expect(title(built(DIFFERENT, { itinerary }))).toBe('Bus 1: Lobby at 09:00 · Bus 2: Lobby at 07:15');
    expect(title(saved(built(DIFFERENT, { itinerary })))).toBe('Bus 1: Lobby at 09:00 · Bus 2: Lobby at 07:15');
    expect(title(built(SAME, { itinerary }))).toBe('Lobby at 07:15');
    const bus1 = (pack: PlanPack): PlanPack => ({ ...pack, batches: pack.batches.filter((batch) => batch.id === 'tb_1'), roster: pack.roster.filter((entry) => entry.batchId === 'tb_1') });
    for (const pack of [bus1(built(DIFFERENT)), saved(bus1(built(DIFFERENT)))]) expect(planGroups(pack, now).bar!.title).toBe('Next 09:00');
  });

  it('takes no time from a joined note in an older saved trip, whoever else has one', () => {
    const joined = saved(built([manager('One', 'tb_1', 'Lobby at 09:00'), manager('One', 'tb_2', 'Lobby at 07:15'), manager('All', null, 'Lobby at 06:45')]));
    noTime(joined);
    // The other coach is not on this manager's list, but its note is in the same text.
    noTime({ ...joined, batches: joined.batches.filter((batch) => batch.id === 'tb_1'), contacts: joined.contacts.slice(0, 1), roster: joined.roster.filter((entry) => entry.batchId === 'tb_1') });
  });

  it('leaves the name out when there is only one group, and with an empty roster', () => {
    const two = built([manager('One', 'tb_1', 'Lobby at 07:15'), manager('Two', 'tb_1', 'Gate 2')], { itinerary: 'Arrive and rest.' });
    const bus1 = { ...two, batches: two.batches.filter((batch) => batch.id === 'tb_1'), roster: two.roster.filter((entry) => entry.batchId === 'tb_1') };
    for (const pack of [bus1, saved(bus1)]) {
      noTime(pack);
      expect(planGroups(pack, now).today!.title).toBe('Lobby at 07:15 · Gate 2');
    }
    const whole = built([manager('One', null, 'Lobby at 07:15'), manager('Two', null, 'Gate 2')]);
    for (const pack of [whole, saved(whole)]) expect(dayPlan({ ...pack, batches: [], roster: [] }, now)).toMatchObject({ note: 'Lobby at 07:15 · Gate 2', times: [] });
    // People with no bus are a group too: the coach's notes are not theirs, so the name stays.
    const loose = { ...bus1, roster: [...bus1.roster, person('', { batchLabel: '' })] };
    expect(planGroups(loose, now).today!.title).toBe('Bus 1: Lobby at 07:15 · Bus 1: Gate 2');
  });

  it('cannot tell two coaches with one label apart in an older saved trip', () => {
    const pack = saved(built(SAME));
    noTime({ ...pack, batches: pack.batches.map((batch) => ({ ...batch, label: 'Batch' })), contacts: pack.contacts.map((contact) => ({ ...contact, role: 'Tour manager · Batch' })) });
  });

  it('never puts a note’s time on plans that differ, even when everyone has that note', () => {
    const plans = [tripText, plan(LATE, 'tb_2', { content: LINE.replace('City Palace', 'Amber Fort'), days: undefined })];
    expect(planGroups(built(SAME, { plans }), now)).toMatchObject({ bar: null, today: { big: 'Day 2' } });
  });
});

describe('text plans typed out of order', () => {
  const texts = (trip: string, own?: string): PlanPack => ({
    ...pack(),
    plans: [plan(TRIP, null, { content: trip, days: undefined }), ...(own ? [plan(LATE, 'K02', { content: own, days: undefined })] : [])],
  });
  it('takes the soonest time, and none from tomorrow', () => {
    const result = planGroups(texts('Day 3: 19:30 dinner. 15:00 walk.\nDay 4: 11:00 lake, 08:00 breakfast.', 'Day 3: 16:00 tea, 20:00 dinner.'), at('14:00'));
    expect(result.bar!.title).toBe('15:00 for K01 and K03');
    expect(rows(result)).toEqual(['K02 | 16:00 | Tea']);
    expect(big(planGroups(texts('Day 3: 19:30 dinner. 15:00 walk.\nDay 4: 11:00 lake, 08:00 breakfast.'), at('20:00')))).toEqual([null, 'Day 3', 'of 8', 'See Schedule for today']);
  });

  it('keeps the typed order when the server sends no plans, as today’s app does', () => {
    const { plans: _plans, ...base } = pack();
    expect(planGroups({ ...base, schedule: { itineraryText: 'Day 3: 19:30 dinner. 15:00 walk.', proposalCode: '' } }, at('14:00')).today!.big).toBe('19:30');
  });
});

describe('a group’s own travel dates', () => {
  type Dates = [start: string, end: string];
  const dated = (setup: Setup, dates: Record<string, Dates>): PlanPack => {
    const base = pack(setup);
    return { ...base, batches: base.batches.map((batch) => ({ ...batch, travelEndDate: dates[batch.id]?.[1] ?? '', travelStartDate: dates[batch.id]?.[0] ?? '' })) };
  };
  const two = { groups: K(1, 2), own: { K01: LATE } };

  it('leaves a coach that has not left out of what is next, and says when it starts', () => {
    const result = planGroups(dated(two, { K02: ['2026-12-13', '2026-12-16'] }), at(MORNING));
    expect(big(result)).toEqual(['Next for K01', '11:00', 'in 1 h 19', GONDOLA]);
    expect(rows(result)).toEqual(['K02 | Starts 13 Dec']);
    expect(result.bar!.title).toBe('11:00 for K01');
    expect(result.headcount.byCoach.K02!.text).toBe('K02 starts 13 Dec');
    expect(result.headcount.everyone!.text).toBe('11:00 for K01');
  });

  it('names it from the evening before', () => {
    const result = planGroups(dated(two, { K02: ['2026-12-12', '2026-12-16'] }), at(EVENING));
    expect(big(result)).toEqual(['Next for K02', '08:00', 'tomorrow', PAHALGAM]);
    expect(result.bar).toBeNull();
    expect(rows(planGroups(dated(two, { K02: ['2026-12-12', '2026-12-16'] }), at(MORNING)))).toEqual([`K02 | 08:00 | Tomorrow · ${PAHALGAM}`]);
  });

  it('counts the first and the last day, and nothing after it', () => {
    expect(planGroups(dated(two, { K02: ['2026-12-11', '2026-12-11'] }), at(MORNING)).bar!.title).toBe('10:15 for K02');
    expect(rows(planGroups(dated(two, { K02: ['2026-12-11', '2026-12-11'] }), at(EVENING)))).toEqual(['K02 | No times left today']);
    expect(rows(planGroups(dated(two, { K02: ['2026-12-09', '2026-12-10'] }), at(MORNING)))).toEqual(['K02 | Ended 10 Dec']);
  });

  it('counts a group without dates, or with dates that cannot be read, as travelling', () => {
    const plain = planGroups(pack(two), at(MORNING)).today;
    for (const dates of [['', ''], ['soon', 'later'], ['2026-12-13', ''], ['2026-12-16', '2026-12-13']] as Dates[]) {
      expect(planGroups(dated(two, { K02: dates }), at(MORNING)).today).toEqual(plain);
    }
  });

  it('names the time when coaches on one plan travel on different days, with and without plans', () => {
    const base = dated({ groups: K(1, 2) }, { K02: ['2026-12-13', '2026-12-16'] });
    const text = { ...base, plans: undefined, schedule: { itineraryText: `Day 3: 10:15 ${GONDOLA}. 13:00 lunch.`, proposalCode: '' } };
    for (const source of [base, text]) {
      const result = planGroups(source, at(MORNING));
      expect(result.picker).toBeNull();
      expect(big(result)).toEqual(['Next for K01', '10:15', 'in 34 min', GONDOLA]);
      expect(rows(result)).toEqual(['K02 | Starts 13 Dec']);
      expect(result.today!.list).toEqual([]);
    }
  });

  it('keeps the plan open to read on Trip', () => {
    const { choices } = planGroups(dated(two, { K02: ['2026-12-13', '2026-12-16'] }), at(MORNING));
    expect(choices.map((choice) => choice.label)).toEqual(['K02', 'K01']);
    expect(choices[0]!.today.map((entry) => entry.state)).toEqual(['done', 'later', 'later', 'later']);
  });

  it('says so when nobody travels today or tomorrow', () => {
    const one = planGroups(dated({ groups: ['K02'] }, { K02: ['2026-12-13', '2026-12-16'] }), at(MORNING));
    expect(big(one)).toEqual([null, 'Day 3', 'of 8', 'Starts 13 Dec']);
    expect([one.bar, one.headcount.everyone]).toEqual([null, null]);
    const both = planGroups(dated({ groups: K(1, 2) }, { K01: ['2026-12-09', '2026-12-10'], K02: ['2026-12-13', '2026-12-16'] }), at(MORNING));
    expect(big(both)).toEqual([null, 'Day 3', 'of 8', 'No times left today']);
    expect(rows(both)).toEqual(['K01 | Ended 10 Dec', 'K02 | Starts 13 Dec']);
  });

  it('names people with no bus when the coaches on their plan do not travel', () => {
    const result = planGroups(dated({ ...two, noBus: true }, { K02: ['2026-12-13', '2026-12-16'] }), at(MORNING));
    expect(big(result)[0]).toBe('Next for people with no bus');
    expect(rows(result)).toEqual([`K01 | 11:00 | ${GONDOLA}`, 'K02 | Starts 13 Dec']);
    expect(result.headcount.byCoach[NO_BUS_KEY]!.text).toBe('With no bus, next 10:15, in 34 min');
  });

  it('counts the days of a group’s own undated plan from its own first day', () => {
    const base = dated({ groups: K(1, 2), own: { K02: LATE } }, { K02: ['2026-12-10', '2026-12-16'] });
    // Its own Day 2 is 11 December; by the trip's count that is Day 3.
    const days = [{ date: null, day: 2, stops: [stop(['11:30', 'Own second day'], 0)], title: null }, { date: null, day: 3, stops: [stop(['09:50', 'Own third day'], 0)], title: null }];
    const own = (extra: Partial<StaffTripPlan>) => ({ ...base, plans: [plan(TRIP, null), plan(LATE, 'K02', extra)] });
    expect(rows(planGroups(own({ days }), at(MORNING)))).toEqual(['K02 | 11:30 | Own second day']);
    expect(rows(planGroups(own({ content: 'Day 2: 11:30 own second day.\nDay 3: 09:50 own third day.', days: undefined }), at(MORNING)))[0]).toMatch(/^K02 \| 11:30/);
    const unknown = { ...own({ days }), batches: base.batches.map(({ id, label }) => ({ id, label })) };
    expect(planGroups(unknown, at(MORNING)).today!.big).toBe('09:50');
  });
});

it('says every name aloud when the bar can only show a number', () => {
  const { bar } = planGroups(pack({ groups: EIGHT, own: Object.fromEntries(K(2, 4, 6).map((id) => [id, LATE])) }), at(MORNING));
  expect(bar).toMatchObject({ restShort: 'for 5 coaches', spoken: `10:15 for K01, K03, K05, K07, K08, ${GONDOLA}` });
});
