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

export interface Wall {
  /** The trips under the wall are older than the one at its front, so their heading says "earlier". */
  earlier: boolean;
  /** The windows on the wall, front first: the lead and the trips after it, or the latest one over. */
  front: readonly TripSummary[];
  /** The trips over, as rows under the wall. */
  past: readonly TripSummary[];
}

/** Journeys' rows as its wall and the rows under it. With nothing to come, the latest past trip takes the front. */
export function journeyWall(rows: readonly JourneyRow[]): Wall {
  const rails = journeyRails(rows);
  const front = rails.find((rail) => rail.headless)?.trips;
  const past = rails.filter((rail) => !rail.headless).flatMap((rail) => rail.trips);
  return front ? { earlier: false, front, past } : { earlier: true, front: past.slice(0, 1), past: past.slice(1) };
}
