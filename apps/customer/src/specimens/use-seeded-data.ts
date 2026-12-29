import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { useMemo } from 'react';

import type { CachedResult } from '@citius/data';
import { useCustomerSession } from '@/features/session/session';
import { useTrip, useTrips } from '@/features/trips/use-trips';
import { useStoredValue } from '@/lib/app-store';
import { PENDING_INVITE_KEY } from '@/lib/store-keys';

import { seedDetail, seedTrips } from './seed';
import { useSeed } from './use-specimen';

/** The offline seed's saved copy is from this morning, 07:12. */
const SAVED_AT_MS = (7 * 60 + 12) * 60_000;

/**
 * The screens' data: the traveller's own (`useTrips`, `useTrip`, the session's offline flag) in
 * every normal build; in a specimen build with a seed on, the seed's fake data in its place. The
 * real queries keep running either way, so the perf marks and the saved answers are untouched.
 */
export function useJourneysData() {
  const trips = useTrips();
  const { offline } = useCustomerSession();
  const [pendingInvite] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const seed = useSeed();
  const today = useToday();
  const seeded = useMemo(() => (seed === 'off' ? null : seedTrips(seed, today)), [seed, today]);
  if (seed === 'off') return { offline, pendingInvite, trips };
  const savedAt = today + SAVED_AT_MS;
  const result: CachedResult<TripSummary[]> =
    seeded === null
      ? { data: undefined, savedAt: null, status: seed === 'notSaved' ? 'unavailable' : 'loading' }
      : { data: seeded, savedAt: seed === 'offline' ? savedAt : null, status: seed === 'offline' ? 'saved' : 'live' };
  return { offline: seed === 'offline' || seed === 'notSaved', pendingInvite: seed === 'invite' || seed === 'inviteNew' ? 'seed' : null, trips: result };
}

/** One trip's detail and the summary the list already holds, seeded for a `seed-` trip id. */
export function useTripData(tripId: string | undefined) {
  const trip = useTrip(tripId);
  const trips = useTrips();
  const { offline } = useCustomerSession();
  const seed = useSeed();
  const today = useToday();
  const seeded = useMemo(() => (tripId?.startsWith('seed-') ? seedDetail(tripId, today) : undefined), [today, tripId]);
  if (seeded) {
    const detail: CachedResult<TripDetail | null> = {
      data: seeded,
      savedAt: seed === 'offline' ? today + SAVED_AT_MS : null,
      status: seed === 'offline' ? 'saved' : 'live',
    };
    return { offline: seed === 'offline', summary: seeded.trip, trip: detail };
  }
  const summary = trip.data?.trip ?? trips.data?.find((item) => item.tripId === tripId);
  return { offline, summary, trip };
}
