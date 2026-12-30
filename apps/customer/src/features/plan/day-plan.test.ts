import { tripSchedule } from '@citius/core/src/schedule';

import { dayPlan, dayStops, firstClock, mapQuery, minuteOfDay, type PlanRow } from './day-plan';

const at = (year: number, month: number, day: number, hour = 9, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();
const day = (year: number, month: number, date: number) => new Date(year, month - 1, date).getTime();

const JAIPUR = [
  'Day 1 (2026-12-06): Arrival in Jaipur. Check-in at Hotel Clarks Amer.',
  'Day 2 (2026-12-07): 08:30 Amber Fort (elephant ride optional), 13:00 Lunch at the hotel; 15:30 Hawa Mahal visit.',
  'Day 3 (2026-12-08): 09:00 team-building at the resort, 20:00 awards night.',
  'Day 4 (2026-12-09): Fly home from Jaipur.',
].join('\n');

function planAt(now: number, text = JAIPUR, phase: 'upcoming' | 'ongoing' | 'past' = 'ongoing') {
  const { steps } = tripSchedule(text, '2026-12-06', '2026-12-09', day(new Date(now).getFullYear(), new Date(now).getMonth() + 1, new Date(now).getDate()));
  return dayPlan(steps, { destination: 'Jaipur', minutes: minuteOfDay(now), phase });
}

function stopRows(rows: PlanRow[]) {
  return rows.filter((row): row is Extract<PlanRow, { kind: 'stop' }> => row.kind === 'stop');
}

describe('a stop card from the plan text', () => {
  it('splits a line at the times that open its parts, and keeps a deadline in the words', () => {
    const stops = dayStops('09:00 team-building at the resort, 15:30 Hawa Mahal visit, 20:00 awards night.\nLunch in the meadow, back by 5 pm.', 'd');
    expect(stops.map(({ minutes, place, time }) => ({ minutes, place, time }))).toEqual([
      { minutes: 540, place: 'team-building at the resort', time: '09:00' },
      { minutes: 930, place: 'Hawa Mahal visit', time: '15:30' },
      { minutes: 1200, place: 'awards night', time: '20:00' },
      { minutes: null, place: 'Lunch in the meadow, back by 5 pm', time: null },
    ]);
  });

  it('reads 12-hour times, ranges and a time written after its words', () => {
    const stops = dayStops('3:30 pm Boat ride; 9.15 a.m. Breakfast\n09:00–11:00 City tour\nDinner, 8 pm.', 'd');
    expect(stops.map(({ minutes, place, time }) => ({ minutes, place, time }))).toEqual([
      { minutes: 930, place: 'Boat ride', time: '3:30 pm' },
      { minutes: 555, place: 'Breakfast', time: '9.15 a.m.' },
      { minutes: 540, place: 'City tour', time: '09:00–11:00' },
      { minutes: 1200, place: 'Dinner', time: '8 pm' },
    ]);
  });

  it('takes the first sentence or the words before a colon as the place, and the rest as its note', () => {
    const [arrive, gardens, fort] = dayStops('Arrive in Srinagar. Houseboat check-in on Dal Lake.\nMughal gardens: Nishat and Shalimar.\nAmber Fort (elephant ride optional)', 'd');
    expect(arrive).toMatchObject({ note: 'Houseboat check-in on Dal Lake.', place: 'Arrive in Srinagar', time: null });
    expect(gardens).toMatchObject({ note: 'Nishat and Shalimar.', place: 'Mughal gardens' });
    expect(fort).toMatchObject({ note: 'elephant ride optional', place: 'Amber Fort' });
  });

  it('leaves out what the text does not say: no time, no note, no map without a named place', () => {
    const [stop] = dayStops('Lunch in the meadow', 'd');
    expect(stop).toEqual({ end: null, key: 'd-0', mapQuery: null, minutes: null, note: null, place: 'Lunch in the meadow', stay: false, time: null });
  });

  it('takes a time out of the words when it closes its sentence after "at" or "from", and only then', () => {
    const [dinner, terrace, coach, ride] = dayStops('Dinner at 8 pm.\nDinner on the beach terrace from 19:30.\nCoach at 07:15 from the lobby.\nSunset ride at 18:00 to 19:00.', 'd');
    expect(dinner).toMatchObject({ note: null, place: 'Dinner', time: '8 pm' });
    expect(terrace).toMatchObject({ note: null, place: 'Dinner on the beach terrace', time: '19:30' });
    // In the middle of its sentence the time is part of what it says.
    expect(coach).toMatchObject({ place: 'Coach at 07:15 from the lobby', time: '07:15' });
    expect(ride).toMatchObject({ end: 1140, place: 'Sunset ride', time: '18:00–19:00' });
    // Nothing but the time: the words stay as written.
    expect(dayStops('Lunch. At 13:00.', 'd')[0]).toMatchObject({ note: 'At 13:00.', place: 'Lunch', time: '13:00' });
  });

  it('does not end a sentence at an abbreviation', () => {
    expect(dayStops("Visit St. Mary's Church. Mass at noon.", 'd')[0]).toMatchObject({ note: 'Mass at noon.', place: "Visit St. Mary's Church" });
  });

  it('marks a check-in, a check-out and a night as the hotel, but not a night on the way', () => {
    const marked = (lines: readonly string[]) => lines.filter((line) => dayStops(line, 'd')[0]!.stay);
    const hotel = [
      'Check-in at Hotel Clarks Amer',
      'Check out after breakfast',
      'Check out by 11:00, coach to Agra',
      'Check in at hotel for day use',
      'Overnight at Pahalgam',
      'Overnight stay at the hotel after the flight',
      'Overnight at the hotel near the bus stand',
      'Overnight in Kyoto, coach at 08:00',
      'Night stay in Tokyo',
      'Stay at the Coach House hotel',
      'Overnight train to Agra, check in at the hotel',
      'Check-in at the hotel after the overnight flight',
    ];
    const onTheWay = [
      ...['train', 'bus', 'coach', 'flight', 'ferry', 'ship', 'cruise'].flatMap((way) => [`Overnight ${way} to Varanasi`, `Overnight in the ${way}`, `Overnight on ${way}`, `Overnight stay in the ${way}`, `Overnight by AC ${way}`, `Stay on the ${way}`]),
      'Overnight on board the ship',
      'Overnight sleeper bus to Manali',
      'Overnight Volvo to Manali',
      'Overnight journey to Manali',
      'Overnight drive to Leh',
    ];
    const other = ['Hawa Mahal visit', 'Back to the hotel', 'Early breakfast at the hotel', 'Night market'];
    expect(marked(hotel)).toEqual(hotel);
    expect(marked([...onTheWay, ...other])).toEqual([]);
  });

  it('searches the maps app for the named place, whole and as it is written, with nothing of the trip', () => {
    expect(mapQuery('Arrive in Srinagar', false)).toBe('Srinagar');
    expect(mapQuery('Hawa Mahal visit', false)).toBe('Hawa Mahal');
    expect(mapQuery('Gulmarg gondola to Kongdoori', false)).toBe('Kongdoori');
    expect(mapQuery('Fly home from Jaipur', false)).toBe('Jaipur');
    expect(mapQuery('Check-in at Hotel Clarks Amer', false)).toBe('Hotel Clarks Amer');
    expect(mapQuery("Visit St. Mary's Church", false)).toBe("St. Mary's Church");
    expect(mapQuery('Mughal gardens', true)).toBe('Mughal gardens');
    // The town that the line ends in is a part of what is written.
    expect(mapQuery('City Palace, Udaipur', false)).toBe('City Palace, Udaipur');
    expect(mapQuery('Golden Temple darshan, Amritsar', false)).toBe('Golden Temple, Amritsar');
    expect(mapQuery('team-building at the resort', false)).toBeNull();
    expect(mapQuery('Lunch in the meadow', false)).toBeNull();
    expect(mapQuery('Free day', false)).toBeNull();
    expect(mapQuery('City Tour', false)).toBeNull();
    expect(mapQuery('Note', true)).toBeNull();
  });

  it.each(['City Palace', 'Gardens by the Bay', 'Museum of Islamic Art', 'Basilica of Bom Jesus', 'Gateway of India', 'Temple of the Tooth', 'Tea Museum', 'The Ridge', 'Night Safari', 'Kuta Beach', 'Forbidden City', 'A Famosa', 'Hotel Yak and Yeti'])('sends every word of a name: %s', (name) => {
    for (const line of [name, `Visit ${name}`, `Dinner at ${name}`, `Evening at ${name}, 7 pm`]) expect(dayStops(line, 'd')[0]!.mapQuery).toBe(name);
  });
});

describe('where the day plan opens', () => {
  it('opens on today', () => {
    const plan = planAt(at(2026, 12, 8));
    const row = plan.rows[plan.open!];
    expect(row).toMatchObject({ kind: 'day', step: { dayLabel: 'Day 3', state: 'current' } });
  });

  it('opens at the top before the trip starts and after it ends', () => {
    expect(planAt(at(2026, 12, 1), JAIPUR, 'upcoming').open).toBeNull();
    expect(planAt(at(2026, 12, 20), JAIPUR, 'past').open).toBeNull();
  });

  it('opens at the top on the first day', () => {
    expect(planAt(at(2026, 12, 6)).open).toBeNull();
  });
});

describe('the next stop', () => {
  it("is today's first stop not begun yet, after the one happening now", () => {
    const plan = planAt(at(2026, 12, 7, 10, 15));
    expect(plan.now).toMatchObject({ stop: { place: 'Amber Fort', time: '08:30' } });
    expect(plan.next).toMatchObject({ stop: { place: 'Lunch at the hotel', time: '13:00' }, today: true });
    expect(plan.rows[plan.next!.row]).toMatchObject({ kind: 'stop', state: 'next' });
    expect(plan.rows[plan.now!.row]).toMatchObject({ kind: 'stop', state: 'now' });
    const today = stopRows(plan.rows).filter((row) => row.today);
    expect(today.map((row) => row.state)).toEqual(['now', 'next', 'ahead']);
  });

  it('counts a stop starting this minute as now, and the one before it as done', () => {
    const plan = planAt(at(2026, 12, 7, 15, 30));
    expect(plan.now?.stop.place).toBe('Hawa Mahal visit');
    expect(stopRows(plan.rows).filter((row) => row.today).map((row) => row.state)).toEqual(['done', 'done', 'now']);
  });

  it("moves to the next day's first stop once today has nothing left", () => {
    const plan = planAt(at(2026, 12, 7, 16, 0));
    expect(plan.now?.stop.place).toBe('Hawa Mahal visit');
    expect(plan.next).toMatchObject({ step: { dayLabel: 'Day 3' }, stop: { place: 'team-building at the resort' }, today: false });
  });

  it('ends the last timed stop two hours after it begins, not at midnight', () => {
    const states = (hour: number, minute: number) =>
      stopRows(planAt(at(2026, 12, 7, hour, minute)).rows).filter((row) => row.today).map((row) => row.state);
    expect(states(17, 29)).toEqual(['done', 'done', 'now']);
    expect(states(17, 30)).toEqual(['done', 'done', 'done']);
    const late = planAt(at(2026, 12, 7, 21, 0));
    expect(late.now).toBeNull();
    expect(late.next).toMatchObject({ step: { dayLabel: 'Day 3' }, today: false });
  });

  it('is the first stop of day 1 before the trip starts', () => {
    expect(planAt(at(2026, 12, 1), JAIPUR, 'upcoming').next).toMatchObject({ stop: { place: 'Arrival in Jaipur' }, today: false });
  });

  it('is not guessed on a day with no times', () => {
    const plan = planAt(at(2026, 12, 6, 11, 0));
    expect(plan.next).toBeNull();
    expect(stopRows(plan.rows).filter((row) => row.today).map((row) => row.state)).toEqual(['ahead']);
  });

  it('is none once the trip is over, and past days are done', () => {
    const plan = planAt(at(2026, 12, 20), JAIPUR, 'past');
    expect(plan.next).toBeNull();
    expect(stopRows(plan.rows).every((row) => row.state === 'done')).toBe(true);
  });
});

describe('the rows', () => {
  it('heads each day and keeps lines before the first day as text', () => {
    const { steps } = tripSchedule('Welcome to Rajasthan.\nDay 1: Arrive\nDay 2: Fort', '2026-12-06', '2026-12-07', day(2026, 12, 6));
    const plan = dayPlan(steps, { destination: 'Jaipur', minutes: 600, phase: 'ongoing' });
    expect(plan.rows.map((row) => row.kind)).toEqual(['text', 'day', 'stop', 'day', 'stop']);
    expect(plan.days.map((step) => step.dayLabel)).toEqual(['Day 1', 'Day 2']);
  });

  it('shows a day with no words as its heading alone', () => {
    const { steps } = tripSchedule('', '2026-12-06', '2026-12-08', day(2026, 12, 7));
    const plan = dayPlan(steps, { destination: 'Jaipur', minutes: 600, phase: 'ongoing' });
    expect(plan.rows.map((row) => row.kind)).toEqual(['day', 'day', 'day']);
    expect(plan.next).toBeNull();
    expect(plan.rows[plan.open!]).toMatchObject({ step: { dayLabel: 'Day 2' } });
  });
});

/** The test server's Bali trip, as the office wrote it. */
const BALI = [
  'Day 1: Arrive Denpasar. Meet the Citius team at arrivals and transfer to the Seminyak hotel.',
  'Day 2: Ubud: Tegallalang rice terraces, Ubud palace and the art market. Lunch at a village warung.',
  'Day 3: Dealers conference at the hotel ballroom, 09:30 to 13:00. Evening beach dinner.',
  'Day 4: Nusa Penida day cruise. Coach leaves the lobby at 07:15.',
  'Day 5: Free morning. Uluwatu temple at sunset and the Kecak dance.',
  'Day 6: Check out by 11:00 and fly home.',
].join('\n');

/** Day 3 of the Bali trip (8 December) at `hour`:`minute`. */
function baliAt(hour: number, minute: number) {
  const { steps } = tripSchedule(BALI, '2026-12-06', '2026-12-11', day(2026, 12, 8));
  return dayPlan(steps, { destination: 'Bali', minutes: hour * 60 + minute, phase: 'ongoing' });
}

function baliToday(plan: ReturnType<typeof baliAt>) {
  return stopRows(plan.rows)
    .filter((row) => row.today)
    .map((row) => ({ place: row.stop.place, state: row.state, time: row.stop.time }));
}

describe('the Bali plan', () => {
  it('reads each day as its stops, the time with the sentence it is in', () => {
    const plan = baliAt(10, 3);
    const days = plan.days.map((step) =>
      stopRows(plan.rows)
        .filter((row) => plan.days[row.day] === step)
        .map(({ stop }) => ({ minutes: stop.minutes, note: stop.note, place: stop.place, stay: stop.stay, time: stop.time })),
    );
    expect(days).toEqual([
      [{ minutes: null, note: 'Meet the Citius team at arrivals and transfer to the Seminyak hotel.', place: 'Arrive Denpasar', stay: false, time: null }],
      [{ minutes: null, note: 'Tegallalang rice terraces, Ubud palace and the art market. Lunch at a village warung.', place: 'Ubud', stay: false, time: null }],
      [
        { minutes: 570, note: null, place: 'Dealers conference at the hotel ballroom', stay: false, time: '09:30–13:00' },
        { minutes: null, note: null, place: 'Evening beach dinner', stay: false, time: null },
      ],
      // The card shows 07:15 beside the place, so the note does not say it again.
      [{ minutes: 435, note: 'Coach leaves the lobby.', place: 'Nusa Penida day cruise', stay: false, time: '07:15' }],
      [{ minutes: null, note: 'Uluwatu temple at sunset and the Kecak dance.', place: 'Free morning', stay: false, time: null }],
      // "by 11:00" is a deadline: it stays in the words.
      [{ minutes: null, note: null, place: 'Check out by 11:00 and fly home', stay: true, time: null }],
    ]);
    expect(stopRows(plan.rows).find((row) => row.stop.time === '09:30–13:00')?.stop.end).toBe(780);
  });

  it('reads every way of writing a range', () => {
    for (const range of ['09:30 to 13:00', '09:30–13:00', '09:30-13:00']) {
      expect(dayStops(`Dealers conference at the hotel ballroom, ${range}. Evening beach dinner.`, 'd')).toMatchObject([
        { end: 780, minutes: 570, place: 'Dealers conference at the hotel ballroom', time: '09:30–13:00' },
        { minutes: null, place: 'Evening beach dinner', time: null },
      ]);
    }
  });

  it('starts a new stop only at a sentence or line that opens with a time', () => {
    expect(dayStops('Nusa Penida day cruise. 07:15 Coach leaves the lobby.', 'd')).toMatchObject([
      { minutes: null, place: 'Nusa Penida day cruise' },
      { minutes: 435, place: 'Coach leaves the lobby', time: '07:15' },
    ]);
  });

  it('offers the maps app only for a named place, searching that name in Bali', () => {
    const plan = baliAt(10, 3);
    expect(stopRows(plan.rows).map(({ stop }) => [stop.place, stop.mapQuery])).toEqual([
      ['Arrive Denpasar', 'Denpasar'],
      ['Ubud', 'Ubud'],
      ['Dealers conference at the hotel ballroom', null],
      ['Evening beach dinner', null],
      ['Nusa Penida day cruise', 'Nusa Penida'],
      ['Free morning', null],
      ['Check out by 11:00 and fly home', null],
    ]);
  });

  it('at 08:00 the conference is next', () => {
    const plan = baliAt(8, 0);
    expect(plan.now).toBeNull();
    expect(plan.next).toMatchObject({ stop: { place: 'Dealers conference at the hotel ballroom' }, today: true });
    expect(baliToday(plan).map((stop) => stop.state)).toEqual(['next', 'ahead']);
  });

  it('at 10:03 the conference is now and the beach dinner next', () => {
    const plan = baliAt(10, 3);
    expect(plan.now).toMatchObject({ stop: { place: 'Dealers conference at the hotel ballroom', time: '09:30–13:00' } });
    expect(plan.next).toMatchObject({ stop: { place: 'Evening beach dinner' }, today: true });
    expect(baliToday(plan).map((stop) => stop.state)).toEqual(['now', 'next']);
    expect(plan.rows[plan.next!.row]).toMatchObject({ state: 'next', stop: { place: 'Evening beach dinner' } });
  });

  it('at 14:00 the conference is done and the beach dinner next', () => {
    const plan = baliAt(14, 0);
    expect(plan.now).toBeNull();
    expect(plan.next).toMatchObject({ stop: { place: 'Evening beach dinner' }, today: true });
    expect(baliToday(plan).map((stop) => stop.state)).toEqual(['done', 'next']);
  });

  it('at 23:59 the beach dinner is still next: a stop with no time is not done before the day ends', () => {
    const plan = baliAt(23, 59);
    expect(plan.now).toBeNull();
    expect(plan.next).toMatchObject({ stop: { place: 'Evening beach dinner' }, today: true });
    expect(baliToday(plan).map((stop) => stop.state)).toEqual(['done', 'next']);
  });

  it('marks the days before as done and the days after as ahead', () => {
    const plan = baliAt(10, 3);
    const byDay = (index: number) => stopRows(plan.rows).filter((row) => row.day === index).map((row) => row.state);
    expect([0, 1].flatMap(byDay).every((state) => state === 'done')).toBe(true);
    expect([3, 4, 5].flatMap(byDay).every((state) => state === 'ahead')).toBe(true);
  });

  it('marks a stop with no time done once a timed stop written after it has begun', () => {
    const { steps } = tripSchedule('Day 1: Breakfast on the terrace. 09:30 Dealers conference, 13:00 Lunch.', '2026-12-08', '2026-12-08', day(2026, 12, 8));
    const plan = dayPlan(steps, { destination: 'Bali', minutes: 10 * 60, phase: 'ongoing' });
    expect(stopRows(plan.rows).map((row) => row.state)).toEqual(['done', 'now', 'next']);
  });
});

describe('firstClock', () => {
  it("takes the day's first start time, or a deadline its first line names", () => {
    expect(firstClock('Check out by 11:00 and fly home.')).toBe('11:00');
    expect(firstClock('Breakfast, then the 9.15 a.m. ferry; lunch at 13:00')).toBe('9.15 a.m.');
    expect(firstClock('Dinner at 8 pm.')).toBe('8 pm');
    expect(firstClock('Boat 09:30–11:00 on the lake')).toBe('09:30');
    expect(firstClock('Check out by 11:00\nCoach at 13:00 to the airport')).toBe('11:00');
  });

  it('leaves out a deadline later in the day: it is not what comes next', () => {
    expect(firstClock('Gulmarg gondola\nLunch in the meadow, back by 5 pm.')).toBeNull();
    // Later on the day, or later on the line: the time is not the first thing's.
    expect(firstClock('Mughal gardens\nLunch\nCoach leaves 16:30')).toBeNull();
    expect(firstClock('Arrive in Srinagar. Dinner on the houseboat at 20:00.')).toBeNull();
    expect(firstClock('Arrive in Srinagar; 15:00 shikara ride')).toBeNull();
  });

  it('gives nothing for a day with no time in it', () => {
    expect(firstClock('Free day in Ubud')).toBeNull();
    expect(firstClock('Day 2 of 6, room 204')).toBeNull();
  });
});
