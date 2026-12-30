import type { TripFlight, TripStay } from '@citius/backend/customer';

import { parseCalendarDay } from '@/lib/calendar-day';

/**
 * The trip's flights and hotels against the calendar. "Today" is the phone's own calendar day and
 * the time its own clock, as in the day plan. The server's times are as Citius recorded them: a
 * flight has left once its written minute has come, whatever the airport says.
 */

/** Local midnight of a "YYYY-MM-DD" day; null for anything else, and for a day that does not exist. */
export function localDay(value: string | null): number | null {
  const day = parseCalendarDay(value);
  if (!day) return null;
  const date = new Date(day.year, day.month, day.day);
  // "31 Feb" rolls into March: no such day.
  return date.getMonth() === day.month && date.getDate() === day.day ? date.getTime() : null;
}

/** "11:40" as minutes after midnight; null for no time, or words. */
export function clockMinutes(time: string | null): number | null {
  const match = time ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim()) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** By time, those with none after the timed ones, else as sent. */
function byTime(one: TripFlight, other: TripFlight) {
  const [first, second] = [clockMinutes(one.departTime) ?? Infinity, clockMinutes(other.departTime) ?? Infinity];
  return first === second ? 0 : first - second;
}

/** Every flight of the day that begins at `today`, in order. A date given only in words is no day. */
export function flightsOn(flights: readonly TripFlight[] | undefined, today: number): TripFlight[] {
  return (flights ?? []).filter((flight) => localDay(flight.date) === today).sort(byTime);
}

/** Whether a flight has left, `minutes` into the day that begins at `today`. One with no time leaves with its day; one with no real date never does. */
export function hasLeft(flight: TripFlight, today: number, minutes: number): boolean {
  const date = localDay(flight.date);
  if (date === null || date !== today) return date !== null && date < today;
  const departs = clockMinutes(flight.departTime);
  return departs !== null && departs <= minutes;
}

/** Whether the traveller sleeps there tonight, by its dates. With no day out only the first night is known; with no day in, none is. */
export function isStayTonight(stay: TripStay, today: number): boolean {
  const [from, to] = [localDay(stay.checkInDate), localDay(stay.checkOutDate)];
  if (from === null) return false;
  return to === null ? from === today : from <= today && today < to;
}

export type TravelRow = { flight: TripFlight; key: string; kind: 'flight' } | { key: string; kind: 'stay'; stay: TripStay };

/** Where a hotel stands: by its day in, or its day out when only that is known. */
function stayPlace(stay: TripStay) {
  const from = localDay(stay.checkInDate);
  // On one day: the hotel left, the flights, then the hotel reached.
  return from === null ? { day: localDay(stay.checkOutDate), part: 0 } : { day: from, part: 2 };
}

/** The flights and hotels as one list, in the order of the trip. What has no real date comes first, where nobody can take a later flight for the next one. */
export function travelRows(flights: readonly TripFlight[] | undefined, stays: readonly TripStay[] | undefined): TravelRow[] {
  const rows = [
    ...[...(flights ?? [])].sort(byTime).map((flight) => ({ day: localDay(flight.date), part: 1, row: { flight, key: `flight-${flight.id}`, kind: 'flight' } as const })),
    ...(stays ?? []).map((stay) => ({ ...stayPlace(stay), row: { key: `stay-${stay.id}`, kind: 'stay', stay } as const })),
  ];
  return rows
    .sort((one, other) => {
      if (one.day === null || other.day === null) return Number(one.day !== null) - Number(other.day !== null);
      return one.day - other.day || one.part - other.part;
    })
    .map(({ row }) => row);
}
