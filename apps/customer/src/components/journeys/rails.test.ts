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
  it('opens with the lead and the trips coming up on one rail without a heading, then each other section', () => {
    const rails = journeyRails(journeyRows(trips, now));
    expect(rails.map((rail) => [rail.section, rail.headless, rail.trips.map((item) => item.tripId)])).toEqual([
      ['now', true, ['kashmir', 'japan', 'santorini']],
      ['past', false, ['bali']],
    ]);
  });

  it('gives past trips their heading when nothing is coming up', () => {
    const rails = journeyRails(journeyRows([trip('bali', '2026-07-20', '2026-07-24')], now));
    expect(rails.map((rail) => [rail.section, rail.headless])).toEqual([['past', false]]);
  });

  it('draws no rails without trips', () => {
    expect(journeyRails(journeyRows([], now))).toEqual([]);
  });
});

describe('railOrdinals', () => {
  it('numbers the cards from the top, every rail in order', () => {
    const rails = [
      { headless: true, key: 'now', section: 'now', trips: [trip('a', '2027-01-01', '2027-01-05'), trip('b', '2027-02-01', '2027-02-05')] },
      { headless: false, key: 'past', section: 'past', trips: [trip('c', '2025-01-01', '2025-01-05')] },
    ] as unknown as Parameters<typeof railOrdinals>[0];
    expect([...railOrdinals(rails)]).toEqual([
      ['now', 0],
      ['past', 2],
    ]);
  });
});
