import { customerApi } from '@citius/backend/customer';
import { usePerfMark } from '@citius/core/perf';
import { useQuery } from 'convex/react';

import { useCachedAnswer } from '@/features/data/use-cached-query';
import { useCustomerSession } from '@/features/session/session';
import { TRIPS_KEY } from '@/lib/store-keys';

import { useReferenceNow } from './reference-now';

/** The traveller's trips: saved on the phone, refreshed live. */
export function useTrips() {
  const { live } = useCustomerSession();
  const referenceNow = useReferenceNow();
  const answer = useQuery(customerApi.listMyTrips.ref, live ? { referenceNow } : 'skip');
  const trips = useCachedAnswer(TRIPS_KEY, answer, live);
  // Saved trips can show on the first frame (`trips-visible`); this marks the server's answer.
  usePerfMark('customer', 'trips-live', trips.status === 'live');
  return trips;
}

/** One trip's detail: saved on the phone, refreshed live. Null when it is not (or no longer) open. */
export function useTrip(tripId: string | undefined) {
  const { live } = useCustomerSession();
  const referenceNow = useReferenceNow();
  const asking = live && tripId !== undefined;
  const answer = useQuery(customerApi.getMyTrip.ref, asking ? { referenceNow, tripId } : 'skip');
  return useCachedAnswer(tripId ? `trips:detail:${tripId}` : null, answer, asking);
}
