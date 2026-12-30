import type { TripDetail } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { useEffect, useMemo, useState } from 'react';

import { hotelLines } from '@/features/map/trip-map';
import { useTripPlaces } from '@/features/map/use-trip-map';
import type { PlanStep } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';

/** The longest a plan waits for its places. The list of them lies on the phone: only a slow one, copying it out the first time, takes near as long. */
export const LONGEST_WAIT = 1500;
const NONE: readonly PlanStep[] = [];

/**
 * Whether the plan can be drawn as it will stay: its places have been looked up, so each card knows if it has a map button,
 * and the page if it has a map. They are kept, so this is true at once but for the first time a plan is opened, when its
 * placeholder stands a moment longer. Once true it stays so.
 */
export function usePlacesFirst(tripId: string, detail: TripDetail | null | undefined) {
  const today = useToday();
  const steps = useMemo(() => (detail ? planSchedule(detail.plan, detail.trip, today).steps : NONE), [detail, today]);
  const { known } = useTripPlaces({ destination: detail?.trip.destination ?? '', hotels: hotelLines(detail?.stays), tripId }, steps, 0);
  const [ready, setReady] = useState(false);
  if (!ready && detail && (known || !tripId || !steps.some((step) => step.dayLabel))) setReady(true);
  const waits = Boolean(detail) && !ready;
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => setReady(true), LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, [waits]);
  return ready;
}
