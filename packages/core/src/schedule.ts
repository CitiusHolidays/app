import { type LineDate, parseDayLine, programmeLines } from './day-line';

/**
 * The proposal's itinerary text as timeline steps. The text is free-form ("Day 1: Arrive
 * Denpasar.\nDay 2: Ubud tour.", "Day 3 (2026-12-08): 09:00 …"), so this only recognises "Day N"
 * openings, with an optional bracketed date; anything else is kept word for word.
 */

type StepState = 'done' | 'current' | 'upcoming' | 'undated';

export interface ScheduleStep {
  /** "Day 2", or null for a line without a day. */
  dayLabel: string | null;
  /** Local midnight of the step's day, when the trip has a start date. */
  date: number | null;
  key: string;
  state: StepState;
  text: string;
}

const BULLET = /^[-•*·]\s*/;

function dayStart(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

function todayStart(now: number) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Local midnight of a bracketed date. "7 Dec" takes its year from the trip's start (or from `now`
 * without one), and the year after when the month falls before the start's: a trip from 30 Dec
 * reads "2 Jan" as the new year's.
 */
function writtenDay(date: LineDate, start: Date | null, now: number) {
  let year = date.year;
  if (year === null) {
    const reference = start ?? new Date(now);
    year = reference.getFullYear() + (start && date.month < start.getMonth() ? 1 : 0);
  }
  const value = new Date(year, date.month, date.day);
  // "31 Feb" rolls into March: no such day.
  return value.getMonth() === date.month ? value.getTime() : null;
}

export function scheduleSteps(itineraryText: string, travelStartDate: string, now: number): ScheduleStep[] {
  const lines = programmeLines(itineraryText)
    .map((line) => line.trim().replace(BULLET, ''))
    .filter(Boolean);
  const start = dayStart(travelStartDate);
  const today = todayStart(now);
  const steps: ScheduleStep[] = [];
  const parsed = lines.map((line) => ({ day: parseDayLine(line), line }));
  const hasDays = parsed.some(({ day }) => day);
  for (const { day: opening, line } of parsed) {
    if (opening) {
      const day = opening.from;
      // The line's own date wins over counting from the start: the office's day numbers can be off by one.
      let date: number | null = opening.date ? writtenDay(opening.date, start, now) : null;
      if (date === null && start && day >= 1) {
        const value = new Date(start);
        value.setDate(value.getDate() + day - 1);
        date = value.getTime();
      }
      const state: StepState = date === null ? 'undated' : date < today ? 'done' : date === today ? 'current' : 'upcoming';
      // A bracket that is no date ("(Jaipur)") is part of what the office wrote; keep it.
      const text = opening.bracket && !opening.date ? `(${opening.bracket}) ${opening.text}`.trim() : opening.text;
      const dayLabel = opening.to > day ? `Day ${day}–${opening.to}` : `Day ${day}`;
      steps.push({ date, dayLabel, key: `day-${day}-${steps.length}`, state, text });
      continue;
    }
    const previous = steps.at(-1);
    if (hasDays && previous) {
      // A line under a day belongs to that day.
      previous.text = previous.text ? `${previous.text}\n${line}` : line;
      continue;
    }
    steps.push({ date: null, dayLabel: null, key: `line-${steps.length}`, state: 'undated', text: line });
  }
  return steps;
}

const MAX_TRIP_DAYS = 60;

/**
 * One step per trip day from the travel dates alone, for a programme that has no day-by-day text
 * yet. Days carry no invented content: the text is empty and the screen shows the date.
 */
export function tripDays(travelStartDate: string, travelEndDate: string, now: number): ScheduleStep[] {
  const start = dayStart(travelStartDate);
  const end = dayStart(travelEndDate);
  if (!start || !end || end < start) return [];
  const today = todayStart(now);
  const steps: ScheduleStep[] = [];
  for (let day = 1; day <= MAX_TRIP_DAYS; day += 1) {
    const value = new Date(start);
    value.setDate(value.getDate() + day - 1);
    if (value > end) break;
    const date = value.getTime();
    const state: StepState = date < today ? 'done' : date === today ? 'current' : 'upcoming';
    steps.push({ date, dayLabel: `Day ${day}`, key: `trip-day-${day}`, state, text: '' });
  }
  return steps;
}

/** Day steps from the itinerary when it has them, otherwise from the travel dates. */
export function tripSchedule(itineraryText: string, travelStartDate: string, travelEndDate: string, now: number) {
  const steps = scheduleSteps(itineraryText, travelStartDate, now);
  if (steps.some((step) => step.dayLabel)) return { steps, summary: null };
  const days = tripDays(travelStartDate, travelEndDate, now);
  if (days.length === 0) return { steps, summary: null };
  return { steps: days, summary: itineraryText.trim() || null };
}
