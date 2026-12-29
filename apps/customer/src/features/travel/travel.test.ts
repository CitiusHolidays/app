import type { TripFlight, TripStay } from '@citius/backend/customer';

import { clockMinutes, flightsOn, hasLeft, isStayTonight, localDay, travelRows } from './travel';

const flight = (id: string, more: Partial<TripFlight> = {}): TripFlight => ({
  airline: 'ANA',
  arriveTime: null,
  date: null,
  dateLabel: null,
  departTime: null,
  flightNumber: `NH ${id}`,
  from: null,
  id,
  to: null,
  ...more,
});
const stay = (id: string, checkInDate: string | null, checkOutDate: string | null): TripStay => ({ address: null, checkInDate, checkOutDate, city: null, id, mapPlace: null, name: id, note: null, phone: null });
const ids = (rows: ReturnType<typeof travelRows>) => rows.map((row) => (row.kind === 'flight' ? row.flight.id : row.stay.id));
const midnight = (year: number, month: number, day: number) => new Date(year, month - 1, day).getTime();
const TODAY = midnight(2026, 12, 23);
/** Before any minute of the day. */
const NONE = -1;

describe("a flight's day and time", () => {
  it('is the calendar day as written, at the phone’s own midnight', () => {
    expect(localDay('2026-12-23')).toBe(TODAY);
    expect(localDay(' 2026-12-23 ')).toBe(TODAY);
  });

  it('is no day at all when there is no such day', () => {
    for (const none of [null, '', 'soon', '23 Dec', '2026-02-31', '2026-13-01', '2026-00-10']) expect(localDay(none)).toBeNull();
  });

  it('reads a clock time and nothing else', () => {
    expect(['00:00', '9:05', '23:59', ' 11:40 '].map(clockMinutes)).toEqual([0, 545, 1439, 700]);
    expect([null, '', 'TBC', '24:00', '11:60', '11.40', 'about 11:40'].map(clockMinutes)).toEqual([null, null, null, null, null, null, null]);
  });
});

describe("today's flights", () => {
  it('are all of them, by time, with those that have none last', () => {
    const all = [
      flight('late', { date: '2026-12-23', departTime: '22:55' }),
      flight('open', { date: '2026-12-23' }),
      flight('tomorrow', { date: '2026-12-24', departTime: '00:10' }),
      flight('early', { date: '2026-12-23', departTime: '9:40' }),
      flight('words', { dateLabel: '23 Dec' }),
    ];
    expect(flightsOn(all, TODAY).map(({ id }) => id)).toEqual(['early', 'late', 'open']);
  });

  it('are none on a trip from an older server', () => {
    expect(flightsOn(undefined, TODAY)).toEqual([]);
  });

  it('have left from their written minute on, and never without a time', () => {
    const timed = flight('timed', { date: '2026-12-23', departTime: '11:40' });
    expect([699, 700, 701].map((minute) => hasLeft(timed, TODAY, minute))).toEqual([false, true, true]);
    expect(hasLeft(flight('open', { date: '2026-12-23' }), TODAY, 1439)).toBe(false);
  });

  it('change at midnight: one just after it is not yet today’s, and the day before’s has left', () => {
    const night = flight('night', { date: '2026-12-24', departTime: '00:10' });
    expect(flightsOn([night], TODAY)).toEqual([]);
    expect(hasLeft(night, TODAY, 1439)).toBe(false);
    const next = midnight(2026, 12, 24);
    expect(flightsOn([night], next)).toEqual([night]);
    expect([9, 10].map((minute) => hasLeft(night, next, minute))).toEqual([false, true]);
    expect(hasLeft(flight('open', { date: '2026-12-23' }), next, NONE)).toBe(true);
  });

  it('with a date only in words have never left', () => {
    expect(hasLeft(flight('words', { dateLabel: '1 Jan 2020', departTime: '01:00' }), TODAY, 1439)).toBe(false);
  });
});

describe("tonight's hotel", () => {
  it('is the one slept in tonight: from the day in to the day before the day out', () => {
    const nights = stay('ueno', '2026-12-24', '2026-12-27');
    expect([23, 24, 25, 26, 27].map((day) => isStayTonight(nights, midnight(2026, 12, day)))).toEqual([false, true, true, true, false]);
  });

  it('is said of a hotel with no day out only on its first night, and of one with no day in never', () => {
    expect([23, 24].map((day) => isStayTonight(stay('a', '2026-12-23', null), midnight(2026, 12, day)))).toEqual([true, false]);
    expect(isStayTonight(stay('b', null, '2026-12-24'), TODAY)).toBe(false);
    expect(isStayTonight(stay('c', null, null), TODAY)).toBe(false);
  });
});

describe('the list', () => {
  it('runs in the order of the trip, with what has no real date first', () => {
    const rows = travelRows(
      [flight('home', { date: '2026-12-30' }), flight('hop', { date: '2026-12-27', departTime: '10:00' }), flight('words', { dateLabel: 'Early January' }), flight('out', { date: '2026-12-23', departTime: '20:00' })],
      [stay('kyoto', '2026-12-27', '2026-12-30'), stay('anywhere', null, null), stay('tokyo', '2026-12-24', '2026-12-27')],
    );
    expect(ids(rows)).toEqual(['words', 'anywhere', 'out', 'tokyo', 'hop', 'kyoto', 'home']);
  });

  it('puts a hotel known only by its day out before that day’s flight', () => {
    expect(ids(travelRows([flight('home', { date: '2026-12-30', departTime: '08:00' })], [stay('last', null, '2026-12-30')]))).toEqual(['last', 'home']);
  });

  it('is empty without flights or hotels, sent or not', () => {
    expect(travelRows(undefined, undefined)).toEqual([]);
    expect(travelRows([], [])).toEqual([]);
  });
});

/** The same numbers every run (mulberry32), so a failure can be run again. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

it('holds over random flights, hotels, dates in words and clock times', () => {
  const next = random(20261229);
  const pick = <T>(...from: T[]) => from[Math.floor(next() * from.length)]!;
  const two = (value: number) => String(value).padStart(2, '0');
  // Around a new year and a change of the clocks, where days are not all 24 hours.
  const day = (offset: number, spring: boolean) => {
    const date = spring ? new Date(2027, 2, 26 + offset) : new Date(2026, 11, 29 + offset);
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  };
  const seen = { card: 0, left: 0, tonight: 0, words: 0 };
  for (let run = 0; run < 3000; run += 1) {
    const spring = next() < 0.5;
    const span = () => day(Math.floor(next() * 7), spring);
    const flights = Array.from({ length: Math.floor(next() * 6) }, (_, index) =>
      flight(`f${index}`, {
        date: pick(span(), span(), span(), null, '2026-02-30'),
        dateLabel: pick(null, '29 Dec', 'Friday', span()),
        departTime: pick(`${two(Math.floor(next() * 24))}:${two(Math.floor(next() * 60))}`, null, 'TBC'),
      })
    );
    const stays = Array.from({ length: Math.floor(next() * 4) }, (_, index) => stay(`s${index}`, pick(span(), null), pick(span(), null)));
    const minute = Math.floor(next() * 1440);
    const real = (value: string | null | undefined) => (value === '2026-02-30' ? null : (value ?? null));
    // Mostly a day somebody flies.
    const now = pick(span(), real(flights[0]?.date) ?? span(), real(flights[1]?.date) ?? span());
    const today = localDay(now)!;

    // Every one is listed once, and none is made up.
    const rows = travelRows(flights, stays);
    expect(ids(rows).toSorted()).toEqual([...flights, ...stays].map(({ id }) => id).toSorted());
    // By the written days, which order as text; what has none comes first.
    const days = rows.map((row) => (row.kind === 'flight' ? real(row.flight.date) : (row.stay.checkInDate ?? row.stay.checkOutDate)) ?? '');
    expect(days).toEqual(days.toSorted());
    // The day's flights, in the list and on the card, stand in one order.
    const onDay = flightsOn(flights, today);
    expect(onDay.map(({ id }) => id).toSorted()).toEqual(flights.filter(({ date }) => date === now).map(({ id }) => id));
    expect(rows.flatMap((row) => (row.kind === 'flight' && row.flight.date === now ? [row.flight.id] : []))).toEqual(onDay.map(({ id }) => id));
    const times = onDay.map(({ departTime }) => (departTime && /\d/.test(departTime) ? departTime : '~'));
    expect(times).toEqual(times.toSorted());

    for (const one of flights) {
      const date = real(one.date);
      const timed = one.departTime !== null && one.departTime !== 'TBC';
      const left = date !== null && (date < now || (date === now && timed && one.departTime! <= `${two(Math.floor(minute / 60))}:${two(minute % 60)}`));
      expect({ left: hasLeft(one, today, minute), one }).toEqual({ left, one });
      // Words are never read as a day, whatever they say.
      if (date === null) expect(onDay).not.toContain(one);
      seen.left += Number(left);
      seen.words += Number(date === null && one.dateLabel !== null);
    }
    for (const one of stays) {
      const tonight = one.checkInDate !== null && (one.checkOutDate === null ? one.checkInDate === now : one.checkInDate <= now && now < one.checkOutDate);
      expect({ one, tonight: isStayTonight(one, today) }).toEqual({ one, tonight });
      seen.tonight += Number(tonight);
    }
    seen.card += Number(onDay.length > 1);
  }
  // Each kind of case came up often enough to mean something.
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100);
});
