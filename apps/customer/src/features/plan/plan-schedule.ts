import type { PlanDay, PlanStop as ServerStop, TripPlan, TripSummary } from '@citius/backend/customer';
import { type ScheduleStep, tripSchedule } from '@citius/core/src/schedule';

import { parseCalendarDay } from '@/lib/calendar-day';

import { isStay, type PlanStep, type PlanStop } from './day-plan';

/** What was written, or null for nothing but spaces. */
function words(text: string | null | undefined) {
  return text?.trim() || null;
}

function minutesOf(time: string | null) {
  const match = time ? /^(\d{1,2}):(\d{2})$/.exec(time) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function planStop(stop: ServerStop, key: string): PlanStop {
  const time = words(stop.time);
  const endTime = time ? words(stop.endTime) : null;
  const place = words(stop.place) ?? '';
  return {
    end: minutesOf(endTime),
    key,
    mapQuery: words(stop.mapPlace),
    meetingPoint: words(stop.meetingPoint),
    minutes: minutesOf(time),
    note: words(stop.note),
    place,
    stay: isStay(place),
    time: time && endTime ? `${time}–${endTime}` : time,
  };
}

/** Local midnight of the day's own date, else counted from the trip's start; null with neither. */
function dateOf(day: PlanDay, travelStartDate: string | null) {
  const own = parseCalendarDay(day.date);
  if (own) return new Date(own.year, own.month, own.day).getTime();
  const start = parseCalendarDay(travelStartDate);
  return start && day.day >= 1 ? new Date(start.year, start.month, start.day + day.day - 1).getTime() : null;
}

/** "08:30 Coaches leave Srinagar": a stop as one line. */
export function stopLine(stop: Pick<PlanStop, 'place' | 'time'>) {
  return [stop.time, stop.place].filter(Boolean).join(' ');
}

/** The day's words for the places that show it as text: its title (else its first stop), then its stops. */
function dayText(title: string | null, stops: readonly PlanStop[]) {
  const [first, ...rest] = stops;
  const shown = title ? stops : rest;
  const heading = title ?? (first ? stopLine(first) : '');
  return [heading, ...shown.map((stop) => `${stopLine(stop).replace(/\.$/, '')}.`)].filter(Boolean).join('\n');
}

function dayStep(day: PlanDay, index: number, travelStartDate: string | null, today: number): PlanStep {
  const date = dateOf(day, travelStartDate);
  const key = `day-${day.day}-${index}`;
  const stops = day.stops.map((stop) => planStop(stop, `${key}-${stop.id}`));
  const title = words(day.title);
  const state: ScheduleStep['state'] = date === null ? 'undated' : date < today ? 'done' : date === today ? 'current' : 'upcoming';
  return { date, dayLabel: `Day ${day.day}`, key, state, stops, text: dayText(title, stops), title };
}

/** The steps, with the words outside the days on the first of the days too: so whoever is given the days alone has them all the same. */
function withAside(steps: readonly PlanStep[]): PlanStep[] {
  const aside = steps.flatMap((step) => (step.dayLabel || !step.text.trim() ? [] : [step.text]));
  const first = steps.findIndex((step) => step.dayLabel);
  return steps.map((step, index) => (aside.length && index === first ? { ...step, aside } : step));
}

/**
 * The plan as its days. The server's own `days` lead: their times, titles, notes, meeting points and
 * map words are shown as sent. A plan without them (an older server, a trip saved earlier, an
 * older plan) is read out of its text, and a trip with no plan gets its travel dates.
 * `published` says whether there is a plan at all.
 */
export function planSchedule(
  plan: TripPlan | null,
  trip: Pick<TripSummary, 'travelEndDate' | 'travelStartDate'>,
  now: number,
): { published: boolean; steps: PlanStep[]; summary: string | null } {
  if (plan?.days?.length) {
    const date = new Date(now);
    const today = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    return { published: true, steps: plan.days.map((day, index) => dayStep(day, index, trip.travelStartDate, today)), summary: null };
  }
  const content = plan?.content ?? '';
  const { steps, summary } = tripSchedule(content, trip.travelStartDate ?? '', trip.travelEndDate ?? '', now);
  return { published: Boolean(content.trim()), steps: withAside(steps), summary };
}
