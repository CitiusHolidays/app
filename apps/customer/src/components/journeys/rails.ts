import type { TripSummary } from '@citius/backend/customer';

import type { JourneyRow, JourneySection } from '@/features/trips/model';

export interface Rail {
  key: string;
  section: JourneySection;
  trips: TripSummary[];
}

/**
 * Journeys' rows (`journeyRows`) as one horizontal rail per section of peek cards: each heading
 * with the trips under it, in the same order. The lead trip is left out, as it is the cover above
 * the rails, and so is a section it leaves empty.
 */
export function journeyRails(rows: readonly JourneyRow[]): Rail[] {
  const rails: Rail[] = [];
  for (const row of rows) {
    if (row.kind === 'section') {
      rails.push({ key: `rail:${row.section}`, section: row.section, trips: [] });
      continue;
    }
    if (row.kind === 'lead') continue;
    rails.at(-1)?.trips.push(row.trip);
  }
  return rails.filter((rail) => rail.trips.length > 0);
}

/**
 * Where each rail's first card sits among Journeys' cards, counting from the top: the lead cover
 * (when there is one) is 0, then every card of every rail in order. The first-load experiment
 * (CH7) animates the first few by this place.
 */
export function railOrdinals(rails: readonly Rail[], hasLead: boolean): ReadonlyMap<string, number> {
  const ordinals = new Map<string, number>();
  let next = hasLead ? 1 : 0;
  for (const rail of rails) {
    ordinals.set(rail.key, next);
    next += rail.trips.length;
  }
  return ordinals;
}
