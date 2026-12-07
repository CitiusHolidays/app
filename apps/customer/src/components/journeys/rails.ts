import type { TripSummary } from '@citius/backend/customer';

import type { JourneyRow, JourneySection } from '@/features/trips/model';

export interface Rail {
  key: string;
  /** The rail that holds the lead trip draws its first card taller. */
  lead: boolean;
  section: JourneySection;
  trips: TripSummary[];
}

/**
 * Journeys' rows (`journeyRows`) as one horizontal rail per section, for the peek-card layouts:
 * each heading with the trips under it, in the same order. `skipLead` leaves the lead trip out,
 * for the layout that shows it as the cover above the rails.
 */
export function journeyRails(rows: readonly JourneyRow[], skipLead = false): Rail[] {
  const rails: Rail[] = [];
  for (const row of rows) {
    if (row.kind === 'section') {
      rails.push({ key: `rail:${row.section}`, lead: false, section: row.section, trips: [] });
      continue;
    }
    if (skipLead && row.kind === 'lead') continue;
    const rail = rails.at(-1);
    if (!rail) continue;
    if (row.kind === 'lead') rail.lead = true;
    rail.trips.push(row.trip);
  }
  return rails.filter((rail) => rail.trips.length > 0);
}
