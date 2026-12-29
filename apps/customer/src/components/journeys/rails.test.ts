import type { TripSummary } from '@citius/backend/customer';

import { journeyRows } from '@/features/trips/model';

import { journeyRails, journeyWall } from './rails';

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

describe('the wall', () => {
  const ids = (list: readonly TripSummary[]) => list.map((item) => item.tripId);
  it('has the lead and the trips after it as windows, and the ones over as rows', () => {
    const { earlier, front, past } = journeyWall(journeyRows(trips, now));
    expect([ids(front), ids(past), earlier]).toEqual([['kashmir', 'japan', 'santorini'], ['bali'], false]);
  });

  it('gives the front to the latest trip over when nothing is coming up', () => {
    const { earlier, front, past } = journeyWall(journeyRows([trip('old', '2025-07-20', '2025-07-24'), trip('bali', '2026-07-20', '2026-07-24')], now));
    expect([ids(front), ids(past), earlier]).toEqual([['bali'], ['old'], true]);
  });

  it('is empty without trips', () => {
    expect(journeyWall([])).toMatchObject({ front: [], past: [] });
  });
});
