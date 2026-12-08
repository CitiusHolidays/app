import type { TripSummary } from '@citius/backend/customer';

/** The photo on Me's cover: a trip's destination (`place` its name), or Citius's own (both null). */
export interface MeCoverPhoto {
  place: string | null;
  trip: TripSummary | null;
}

/** The cover's height: a little under half the screen, so the first rows show beneath it. */
export function meCoverHeight(screenHeight: number) {
  return Math.round(Math.min(Math.max(screenHeight * 0.46, 340), 440));
}

/**
 * What Me's cover shows: the destination of the trip under way or next, or, with no trip (or a
 * trip with no photo yet), one of Citius's own photographs, bundled so it needs no connection.
 * Null while the trips are still on the way, so the wrong photo never shows first.
 */
export function meCoverPhoto(trip: TripSummary | null, loading: boolean): MeCoverPhoto | null {
  if (loading) return null;
  return trip?.cover ? { place: trip.destination, trip } : { place: null, trip: null };
}
