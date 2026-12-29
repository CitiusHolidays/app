import { useClock } from '@citius/core/clock';

import type { TripPack } from '@/features/trip-pack/trip-pack';
import { midnightOf, parseDay, WEEKDAY_DATE } from '@/lib/dates';

import { type BarWords, type PlanGroups, planGroups, type PlanPack, type TodayWords } from './plan-groups';
import { phaseLabel, tripPhase } from './trips';

const MINUTE = 60_000;

/** The last answer for each trip, so the page and the bar over it work a minute out once between them. */
const answers = new WeakMap<PlanPack, { groups: PlanGroups; minute: number }>();

function groupsAt(pack: PlanPack, minute: number) {
  const known = answers.get(pack);
  if (known?.minute === minute) return known.groups;
  const fresh = planGroups(pack, minute);
  // The bar is on every tab: the same words stay the same object, so a minute that changes none redraws nothing.
  const groups = known && JSON.stringify(known.groups.bar) === JSON.stringify(fresh.bar) ? { ...fresh, bar: known.groups.bar } : fresh;
  answers.set(pack, { groups, minute });
  return groups;
}

const minuteOf = (now: number) => Math.floor(now / MINUTE) * MINUTE;

/** Whose time is next, as the page and headcount say it. Moves on once a minute. */
export function usePlanGroups(pack: PlanPack | null): PlanGroups | null {
  return useClock('minute', (now) => (pack ? groupsAt(pack, minuteOf(now)) : null));
}

/** The bar's words alone: what shows them redraws only when they change. */
export function usePlanBar(pack: PlanPack | null): BarWords | null {
  return useClock('minute', (now) => (pack ? groupsAt(pack, minuteOf(now)).bar : null));
}

/** Where a trip stands: people are only still to mark while it is under way. */
export type TripStage = 'after' | 'before' | 'underway';

/** A trip with no dates may be on tour today, so it can be counted. */
export function tripStage(trip: Parameters<typeof tripPhase>[0], today: number): TripStage {
  const phase = tripPhase(trip, today);
  if (phase === 'upcoming') return 'before';
  return phase === 'past' ? 'after' : 'underway';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The words while no day of the trip is on: how long until it starts, or when it ended. */
export function awayWords(pack: Pick<TripPack, 'destination' | 'travelEndDate' | 'travelStartDate'>, today: number): TodayWords {
  const stage = tripStage(pack, today);
  const start = parseDay(pack.travelStartDate.trim());
  const end = parseDay(pack.travelEndDate.trim()) ?? start;
  const words = (big: string, bigNote: string, title: string): TodayWords => ({
    big,
    bigNote,
    calm: true,
    footnote: null,
    heading: null,
    list: [],
    listCaption: null,
    others: [],
    spoken: [bigNote ? `${big} ${bigNote}` : big, title].filter(Boolean).join('. '),
    title,
  });
  // Whole days between two midnights, whatever the clocks did in between.
  const daysTo = (day: Date) => Math.round((day.getTime() - midnightOf(today)) / DAY_MS);
  if (stage === 'before' && start) {
    const days = daysTo(start);
    return words(`${days} ${days === 1 ? 'day' : 'days'}`, 'to go', `Starts ${WEEKDAY_DATE.format(start)}${pack.destination ? ` in ${pack.destination}` : ''}`);
  }
  if (stage === 'after' && end) return words('Finished', '', `Ended ${daysTo(end) === -1 ? 'yesterday, ' : ''}${WEEKDAY_DATE.format(end)}`);
  return words(phaseLabel(pack, today), '', pack.destination);
}
