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
