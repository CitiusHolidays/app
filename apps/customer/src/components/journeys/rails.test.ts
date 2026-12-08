import type { TripSummary } from '@citius/backend/customer';

import { journeyRows } from '@/features/trips/model';

import { journeyRails, railOrdinals } from './rails';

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
  it('puts each other section on its own rail, in order, and leaves the lead to the cover', () => {
    const rails = journeyRails(journeyRows(trips, now));
    expect(rails.map((rail) => [rail.section, rail.trips.map((item) => item.tripId)])).toEqual([
      ['upcoming', ['japan', 'santorini']],
      ['past', ['bali']],
    ]);
  });

  it('draws no rails without trips', () => {
    expect(journeyRails(journeyRows([], now))).toEqual([]);
  });
});

describe('railOrdinals', () => {
  it('numbers the cards from the top: the lead cover first, then every rail in order', () => {
    const rails = [
      { key: 'upcoming', section: 'upcoming', trips: [trip('a', '2027-01-01', '2027-01-05'), trip('b', '2027-02-01', '2027-02-05')] },
      { key: 'past', section: 'past', trips: [trip('c', '2025-01-01', '2025-01-05')] },
    ] as unknown as Parameters<typeof railOrdinals>[0];
    expect([...railOrdinals(rails, true)]).toEqual([
      ['upcoming', 1],
      ['past', 3],
    ]);
    expect(railOrdinals(rails, false).get('upcoming')).toBe(0);
  });
});
