import type { TripSummary } from '@citius/backend/customer';

import { journeyRows } from '@/features/trips/model';

import { journeyRails } from './rails';

const now = new Date(2026, 11, 7, 10).getTime();
const trip = (tripId: string, start: string, end: string): TripSummary => ({
  cover: null,
  destination: tripId,
  groupName: 'Group',
  jobCode: tripId,
  minorCount: 0,
  phase: 'upcoming',
  role: 'traveller',
  travelEndDate: end,
  travelStartDate: start,
  travellerName: null,
  tripId,
});

const trips = [
  trip('kashmir', '2026-12-05', '2026-12-12'),
  trip('japan', '2026-12-19', '2026-12-26'),
  trip('santorini', '2027-02-06', '2027-02-10'),
  trip('bali', '2026-07-20', '2026-07-24'),
];

describe('journey rails', () => {
  it('puts each section on its own rail, the lead first and marked', () => {
    const rails = journeyRails(journeyRows(trips, now));
    expect(rails.map((rail) => [rail.section, rail.lead, rail.trips.map((item) => item.tripId)])).toEqual([
      ['now', true, ['kashmir']],
      ['upcoming', false, ['japan', 'santorini']],
      ['past', false, ['bali']],
    ]);
  });

  it('drops the lead and its empty rail when the lead is the cover', () => {
    const rails = journeyRails(journeyRows(trips, now), true);
    expect(rails.map((rail) => rail.section)).toEqual(['upcoming', 'past']);
  });

  it('draws no rails without trips', () => {
    expect(journeyRails(journeyRows([], now))).toEqual([]);
  });
});
