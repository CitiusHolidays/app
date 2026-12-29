import { planGroups, type PlanPack } from './plan-groups';

/**
 * Whatever staff type, the time named next is the day's true next time, or none is named: a wrong one
 * sends a coach to the wrong stop. The lines here are built from parts whose times are known.
 */

const pack = (day: string): PlanPack => ({ batches: [], contacts: [], roster: [], schedule: { itineraryText: `Day 2: Rest\nDay 3: ${day}\nDay 4: 08:00 leave`, proposalCode: '' }, travelEndDate: '2026-12-12', travelStartDate: '2026-12-09' });
const text = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const EVERY_TEN = Array.from({ length: 24 * 6 }, (_, index) => index * 10 + 1);
/** What Today and the bar name next, through the day. */
const named = (day: string) =>
  EVERY_TEN.map((minutes) => {
    const { bar, today } = planGroups(pack(day), new Date(2026, 11, 11, 0, minutes).getTime());
    expect(JSON.stringify([bar, today])).not.toMatch(/no times left|no timed stops|tomorrow/i);
    expect(today!.big).toBe(bar?.time ?? 'Day 3');
    return bar?.time ?? null;
  });
const inTurn = (times: readonly string[]) => EVERY_TEN.map((minutes) => times.find((time) => time >= text(minutes)) ?? null);
const silent = inTurn([]);

const LEAVE = ['08:30 leave', '8:30 am leave', '08.30 hrs leave'];
const RETURN = ['17:00 return', '5:00 pm return'];
const ends = LEAVE.flatMap((leave) => RETURN.map((back) => [leave, back] as const));

/** A stop at 13:00 that is not read: nothing may be named past it. */
const HIDDEN = ['LUNCH AT 1300', 'BACK BY 1300', 'WALK TO 1300', 'IN 1300', 'ON 1300', 'TEA OR 1300', 'LUNCH IS 1300', 'lunch at 1300', 'LUNCH 1300 HRS', 'LUNCH AT 1300 HRS'];
/** Sessions whose end is typed as an hour alone. */
const RANGES = ['09:30 to 11', '09:30 to 11 session', '09:30 TO 11', '9:30 am to 11', '09:30 hrs to 11 hrs', '09:30to11hrs', '09:30 till 11 session', '09:30 upto 11 session', '09:30-11', '09:30-11 session', '09:30 – 11', '09:30 — 13 hrs'];
/** Numbers that are no time, among times that are read. */
const NUMBERS = ['Festival 2026', 'room 1203', 'flight AI 1427', 'FLIGHT AI 1427', 'flight 6E 2134', 'flight 1427', 'call +91 98765 43210', '2 buses', '1.5 hrs drive', 'walk to 2 temples', 'groups 1 to 4 ride'];

describe('a typed day between a time in the morning and one in the evening', () => {
  it.each(HIDDEN)('never passes over "%s"', (hidden) => {
    for (const [leave, back] of ends) expect(named(`${leave}, ${hidden}, ${back}`)).toEqual(silent);
    expect(named(`08:30 leave, ${hidden}`)).toEqual(silent);
  });

  it.each(RANGES)('is not clear with "%s", first, among others or last', (range) => {
    for (const [leave, back] of ends) for (const day of [`${range}, ${back}`, `${leave}, ${range}, ${back}`, `${leave}, ${range}`]) expect(named(day)).toEqual(silent);
  });

  it.each(NUMBERS)('keeps its times beside "%s"', (number) => {
    for (const [leave, back] of ends) expect(named(`${leave}, ${number}, ${back}`)).toEqual(inTurn(['08:30', '17:00']));
  });

  it.each(['08:30 - 2 buses leave', '08:30 – 40 guests leave', '08:30 to Agra by 2 buses', '08:30 to 6E 2134'])('keeps the time in "%s"', (leave) => {
    expect(named(`${leave}, 17:00 return`)).toEqual(inTurn(['08:30', '17:00']));
  });
});

describe('"2.30 hrs drive", which may be a length or a time', () => {
  const LENGTHS = ['2.30 hrs drive', '2:30 hrs drive to Agra', '1.45 hours journey', '0.45 hr ride', '6.15 HRS DRIVE', '9:30 hrs drive to Agra'];
  const STOPS = ['08:30 leave', '10:15 tea', '13:00 lunch', '18:00 arrive'];
  const STOPS_12 = ['8:30 am leave', '10:15 am tea', '1:00 pm lunch', '6:00 pm arrive'];

  it('is not passed over after a later time', () => {
    expect(named('08:30 leave, 13:00 lunch, 2:30 hrs drive to Agra, 18:00 arrive')).toEqual(silent);
  });

  it.each(LENGTHS)('names nothing for a day with "%s", wherever it stands and however many times are around it', (length) => {
    for (const stops of [STOPS, STOPS_12]) {
      for (let from = 0; from < stops.length; from += 1) {
        for (let to = from + 1; to <= stops.length; to += 1) {
          for (let place = from; place <= to; place += 1) {
            const day = [...stops.slice(from, place), length, ...stops.slice(place, to)].join(', ');
            expect([day, named(day)]).toEqual([day, silent]);
          }
        }
      }
    }
  });

  it('leaves other times written with "hrs" alone', () => {
    expect(named('9:30 hrs breakfast, 14.30 hrs drive to Agra')).toEqual(inTurn(['09:30', '14:30']));
  });
});
