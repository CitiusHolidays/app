import type { TripDetail, TripSummary } from '@citius/backend/customer';

import type { I18n } from '@/i18n/i18n';
import { type CalendarDay, parseCalendarDay } from '@/lib/calendar-day';

import { tripNights } from './cover';
import type { TripStage, TripTiming } from './model';

/** The words for a trip's timing pill: a countdown, the day of the trip, or past. */
export function timingText(i18n: I18n, timing: TripTiming) {
  switch (timing.kind) {
    case 'countdown':
      if (timing.days === 0) return i18n.t('countdown.today');
      if (timing.days === 1) return i18n.t('countdown.tomorrow');
      return i18n.tn('journeys.daysToGo', timing.days);
    case 'progress':
      return i18n.t('progress.day', { day: timing.day, total: timing.total });
    case 'done':
      return i18n.t('phase.past');
    default:
      return i18n.t('journeys.datesTbc');
  }
}

/** The traveller's own group code. The trip page says it once, on the photo, so it comes from whichever answer has it. */
export const ownGroup = (trip: Pick<TripSummary, 'groupCode'>, detail: Pick<TripDetail, 'me' | 'trip'> | undefined) => detail?.me?.groupCode ?? detail?.trip.groupCode ?? trip.groupCode ?? null;

/**
 * The group's name without the place that stands over it: "Rao family" for "Rao family · Japan" under "Japan".
 * Staff write it, so only a part of its own that is the place is left out; null when nothing else is there.
 */
export function groupUnder(groupName: string, place: string) {
  const same = (text: string) => text.trim().toLocaleLowerCase();
  const places = [same(place), same(place.split(/[,:]/)[0] ?? '')];
  // The parts, and between them what parts them.
  const pieces = groupName.trim().split(/(\s*[·|,]\s*|\s+[-–—]\s+)/);
  let name = '';
  for (let at = 0; at < pieces.length; at += 2) {
    const part = pieces[at]!;
    if (!part.trim() || places.includes(same(part))) continue;
    name += (name ? pieces[at - 1] : '') + part;
  }
  return name || null;
}

/** Keeps a number on the line of the word it counts or names ("7 nights", "28 Dec"), by a space that does not break. */
export function keepNumbers(text: string) {
  return text.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');
}

/** The trip's dates in the traveller's language, or null while there are none. */
export function tripDates(i18n: I18n, trip: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>) {
  const dates = i18n.dayRange(trip.travelStartDate, trip.travelEndDate);
  return dates && keepNumbers(dates);
}

/** Dates and nights: "10 Sept – 21 Sept 2026 · 11 nights", or null while there are no dates. */
export function datesAndNights(i18n: I18n, trip: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>) {
  const nights = tripNights(trip.travelStartDate, trip.travelEndDate);
  return [tripDates(i18n, trip), nights ? keepNumbers(i18n.tn('journeys.nights', nights)) : null].filter(Boolean).join(' · ') || null;
}

/** Where a trip stands, under its window: "12 days to go", "Day 3 of 8". Nothing once it is over (its dates say so), or while they are not known. */
export function windowTiming(i18n: I18n, timing: TripTiming) {
  if (timing.kind === 'done' || timing.kind === 'unknown') return null;
  return timingText(i18n, timing);
}

/** Its dates written out under its window: "9 to 16 December 2026, 7 nights"; a trip that is over has its dates alone. */
export function windowDates(i18n: I18n, trip: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>, { phase }: Pick<TripStage, 'phase'>) {
  const dates = longDates(i18n, trip.travelStartDate, trip.travelEndDate);
  if (!dates) return i18n.t('journeys.datesTbc');
  if (phase === 'past') return keepNumbers(dates);
  const nights = tripNights(trip.travelStartDate, trip.travelEndDate);
  return keepNumbers(nights ? i18n.t('journeys.datesNights', { dates, nights: i18n.tn('journeys.nights', nights) }) : dates);
}

const monthNames = new Map<string, Intl.DateTimeFormat>();

/** "December": the month's name alone (0 is January). One formatter per language. */
function monthName(intl: string, month: number) {
  let format = monthNames.get(intl);
  if (!format) {
    format = new Intl.DateTimeFormat(intl, { month: 'long', timeZone: 'UTC' });
    monthNames.set(intl, format);
  }
  return format.format(new Date(Date.UTC(2026, month, 15)));
}

/**
 * A trip's days with the months written out, the month and year said once when both days share
 * them: "9 to 16 December 2026", "28 December 2026 to 4 January 2027". Only the month's name comes
 * from the phone; the order and any commas are the language's own (`journeys.longDate`), so they are
 * the same on every phone.
 */
function longDates(i18n: I18n, start: string | null, end: string | null) {
  const from = parseCalendarDay(start);
  const to = parseCalendarDay(end);
  const month = (day: CalendarDay) => monthName(i18n.language.intl, day.month);
  const whole = (day: CalendarDay) => i18n.t('journeys.longDate', { day: day.day, month: month(day), year: day.year });
  if (!from || !to) return from || to ? whole((from ?? to)!) : null;
  if (from.year !== to.year) return i18n.t('journeys.dateRange', { from: whole(from), to: whole(to) });
  if (from.month !== to.month) return i18n.t('journeys.dateRange', { from: i18n.t('journeys.longDay', { day: from.day, month: month(from) }), to: whole(to) });
  return from.day === to.day ? whole(to) : i18n.t('journeys.dateRange', { from: String(from.day), to: whole(to) });
}

/** A trip on Journeys as a screen reader says it: its name, where it stands, its dates, and who travels in which group. */
export function tripSpoken(i18n: I18n, trip: TripSummary, stage: TripStage) {
  return [
    trip.destination,
    stage.phase === 'past' ? i18n.t('phase.past') : windowTiming(i18n, stage.timing),
    windowDates(i18n, trip, stage),
    groupUnder(trip.groupName, trip.destination),
    trip.travellerName ? i18n.t('trip.you', { name: trip.travellerName }) : null,
    trip.minorCount > 0 ? i18n.tn('journeys.withChildren', trip.minorCount) : null,
    trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null,
  ]
    .filter(Boolean)
    .join(', ');
}
