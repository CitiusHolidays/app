import type { TripFlight } from '@citius/backend/customer';
import { useClock } from '@citius/core/clock';

import { minuteOfDay } from '@/features/plan/day-plan';

import { clockMinutes, flightsOn } from './travel';

/**
 * The time of the last of today's flights to have left, in minutes after midnight; -1 before any has.
 * It stands for the clock in `hasLeft`, and changes only as a flight leaves, so the page does not
 * draw itself again every minute.
 */
export function useLastLeft(flights: readonly TripFlight[] | undefined, today: number): number {
  const times = flightsOn(flights, today).map((flight) => clockMinutes(flight.departTime) ?? Infinity);
  return useClock('minute', (now) => {
    const minutes = minuteOfDay(now);
    return Math.max(-1, ...times.filter((time) => time <= minutes));
  });
}
