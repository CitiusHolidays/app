import type { TripFlight, TripStay } from '@citius/backend/customer';

import type { I18n } from '@/i18n/i18n';

import { clockMinutes, localDay } from './travel';

/** What the server sent, or null for nothing but spaces. */
export function written(text: string | null | undefined) {
  return text?.trim() || null;
}

/** "Mumbai to Tokyo", or the one end that is known. */
function route(i18n: I18n, flight: TripFlight) {
  const [from, to] = [written(flight.from), written(flight.to)];
  if (from && to) return i18n.t('travel.fromTo', { from, to });
  return from ? i18n.t('travel.from', { place: from }) : to ? i18n.t('travel.to', { place: to }) : null;
}

/** One flight in words, each part null when the server has nothing for it. No day is given for the landing: none is known. */
export function flightWords(i18n: I18n, flight: TripFlight) {
  const departs = written(flight.departTime);
  const time = clockMinutes(departs) === null ? null : departs;
  const lands = written(flight.arriveTime);
  const date = localDay(flight.date);
  return {
    date: date === null ? (written(flight.dateLabel) ?? written(flight.date)) : i18n.weekday(date),
    // A time given in words ("Evening") is shown as it is, beside the rest.
    meta: [time ? null : (departs ?? i18n.t('travel.noTime')), lands ? i18n.t('travel.lands', { time: lands }) : null, written(flight.airline)].filter(Boolean).join(' · '),
    number: written(flight.flightNumber),
    route: route(i18n, flight),
    time,
  };
}
export type FlightWords = ReturnType<typeof flightWords>;

/** "24 to 27 Dec", or the one day that is known. */
function stayDates(i18n: I18n, from: number | null, to: number | null) {
  if (from === null || to === null) return from === null ? (to === null ? null : i18n.t('travel.until', { date: i18n.date(to) })) : i18n.t('travel.from', { place: i18n.date(from) });
  const [start, end] = [new Date(from), new Date(to)];
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return i18n.t('travel.fromTo', { from: sameMonth ? String(start.getDate()) : i18n.date(from), to: i18n.date(to) });
}

/** "Tokyo · 24 to 27 Dec · 3 nights" */
export function stayWords(i18n: I18n, stay: TripStay) {
  const [from, to] = [localDay(stay.checkInDate), localDay(stay.checkOutDate)];
  const ordered = from === null || to === null || from < to;
  const nights = from !== null && to !== null ? Math.round((to - from) / 86_400_000) : 0;
  return [written(stay.city), ordered ? stayDates(i18n, from, to) : i18n.date(from), nights > 0 ? i18n.tn('journeys.nights', nights) : null].filter(Boolean).join(' · ');
}
