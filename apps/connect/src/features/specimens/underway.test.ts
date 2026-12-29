import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { countdownLabel, dayPlan, dayRun, minutesUntil } from '@/features/trips/day-plan';

import { fakedPresent } from './fakes';
import { underwayPack, underwayStatus } from './underway';

const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: 0, tourManagers, travellers });

/** The first of today's times still to come. */
const nextOf = (times: readonly string[], now: number) => times.find((time) => minutesUntil(time, now) !== null) ?? null;

describe('the under-way specimen', () => {
  it('puts the trip on its second day, with the next stop about 40 minutes away and the day run around it', () => {
    const now = new Date(2026, 11, 9, 14, 50, 30).getTime();
    const shown = underwayPack(pack, now);
    const plan = dayPlan(shown, now);
    expect(plan.day).toBe(2);
    const next = nextOf(plan.times, now);
    expect(next).toBe('15:30');
    expect(countdownLabel(minutesUntil(next, now)!)).toBe('in 40 min');
    expect(dayRun(plan.title).map((stop) => stop.what)).toEqual(['Coaches leave for Amber Fort', 'Lunch at the palace', 'Hawa Mahal visit', 'Bazaar walk']);
  });

  it('keeps every stop inside today, so a late evening never shows the last stop as passed (round 1, Android)', () => {
    const now = new Date(2026, 11, 11, 22, 3).getTime();
    const plan = dayPlan(underwayPack(pack, now), now);
    const times = dayRun(plan.title).map((stop) => stop.time);
    expect(times).toEqual(['19:00', '21:00', '22:45', '23:55']);
    expect(nextOf(plan.times, now)).toBe('22:45');
    // The last stop is still to come, never read as an hour already passed.
    expect(minutesUntil('23:55', now)).not.toBeNull();
  });

  it('gives every traveller a number and a calling state, and leaves the saved pack as it was', () => {
    const shown = underwayPack(pack, Date.now());
    expect(shown.roster.every((entry) => entry.phone.length > 0)).toBe(true);
    expect(new Set(shown.roster.map((entry) => entry.callingStatus))).toEqual(new Set(['Done', 'No response', 'Pending']));
    expect(pack.schedule.itineraryText).toBe(commandCenter.proposal?.itinerarySummary);
  });

  it('leaves a status with no pack alone', () => {
    expect(underwayStatus({ kind: 'none' }, Date.now())).toEqual({ kind: 'none' });
  });

  it('marks about one in twenty for "some here", as mockup A\'s 14 of 300', () => {
    const ids = Array.from({ length: 300 }, (_, index) => `t_${index}`);
    expect(fakedPresent('some', ids).size).toBe(15);
    expect(fakedPresent('half', ids).size).toBe(150);
    expect(fakedPresent('allClear', ids).size).toBe(300);
  });
});
