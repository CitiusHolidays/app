import { todayStop } from './accessory';

const PLAN = 'Day 1: Arrive in Srinagar.\nDay 2: Shikara on Dal Lake.\nDay 3: Gulmarg gondola\nLunch in the meadow.\nDay 4: Pahalgam.';
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10).getTime();

describe('today stop', () => {
  it("is the first line of today's day while the trip is under way", () => {
    expect(todayStop(PLAN, '2026-12-07', '2026-12-10', 'ongoing', at(2026, 12, 9))).toBe('Gulmarg gondola');
    expect(todayStop(PLAN, '2026-12-07', '2026-12-10', 'ongoing', at(2026, 12, 8))).toBe('Shikara on Dal Lake');
  });

  it('is nothing before the trip, after it, or without a plan', () => {
    expect(todayStop(PLAN, '2026-12-07', '2026-12-10', 'upcoming', at(2026, 12, 1))).toBeNull();
    expect(todayStop(PLAN, '2026-12-07', '2026-12-10', 'past', at(2026, 12, 20))).toBeNull();
    expect(todayStop('  ', '2026-12-07', '2026-12-10', 'ongoing', at(2026, 12, 9))).toBeNull();
  });

  it('is nothing when the day has no words yet', () => {
    expect(todayStop('A week in Kashmir.', '2026-12-07', '2026-12-10', 'ongoing', at(2026, 12, 8))).toBeNull();
  });
});
