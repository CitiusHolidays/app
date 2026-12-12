import type { TripSummary } from '@citius/backend/customer';

import type { JourneyRow, JourneySection } from '@/features/trips/model';

export interface Rail {
  /** The first rail, which starts with the lead trip: it sits under the screen's title, without a heading of its own. */
  headless: boolean;
  key: string;
  section: JourneySection;
  trips: TripSummary[];
}

/**
 * Journeys' rows (`journeyRows`) as one horizontal rail per section of peek cards: each heading
 * with the trips under it, in the same order. The lead trip opens the first rail, which goes
 * without its heading (the screen's title is right above it) and carries the trips coming up
 * after it, so the next one peeks at its edge; a section left empty is dropped.
 */
export function journeyRails(rows: readonly JourneyRow[]): Rail[] {
  const rails: Rail[] = [];
  for (const row of rows) {
    if (row.kind === 'section') {
      // The trips coming up join the lead's rail, so the next one peeks at its edge.
      if (row.section === 'upcoming' && rails.at(-1)?.headless) continue;
      rails.push({ headless: false, key: `rail:${row.section}`, section: row.section, trips: [] });
      continue;
    }
    const rail = rails.at(-1);
    if (!rail) continue;
    if (row.kind === 'lead' && rail.trips.length === 0) rail.headless = true;
    rail.trips.push(row.trip);
  }
  return rails.filter((rail) => rail.trips.length > 0);
}

/**
 * Where each rail's first card sits among Journeys' cards, counting from the top: every card of
 * every rail in order, the lead first. The first-load experiment (CH7) animates the first few by
 * this place.
 */
export function railOrdinals(rails: readonly Rail[]): ReadonlyMap<string, number> {
  const ordinals = new Map<string, number>();
  let next = 0;
  for (const rail of rails) {
    ordinals.set(rail.key, next);
    next += rail.trips.length;
  }
  return ordinals;
}
