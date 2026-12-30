import type { TripDetail } from '@citius/backend/customer';
import { act, renderHook } from '@testing-library/react-native';

import { usePlacesFirst } from '@/components/plan/use-places-first';
import { dayPlan } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';

import type { Names } from './place';
import { hotelLines, tripToPlace } from './trip-map';
import { useTripMap } from './use-trip-map';

/** The places of any plan are looked up once for each version of it, by however many pages, and are the same on all of them. */

let mockCalls = 0;
let mockTakes = 0;
jest.mock('./places-list', () => ({
  findNames: () => {
    mockCalls += 1;
    return new Promise((resolve) => setTimeout(() => resolve(mockNames()), mockTakes));
  },
  PLACES_VERSION: 'list-1',
}));
const place = (name: string, lat: number, lng: number, kind: 'area' | 'town', plain: string) => ({ area: '24', country: 'IN', id: lat, kind, lat, lng, name, plain, rank: 60, short: null, sorts: 0, sure: true }) as const;
const mockNames = () =>
  new Map([
    ['rjstn', [place('Rajasthan', 26, 74, 'area', 'rajasthan')]],
    ['jpr', [place('Jaipur', 26.915, 75.82, 'town', 'jaipur')]],
    ['jdpr', [place('Jodhpur', 26.29, 73.02, 'town', 'jodhpur')]],
  ]) as unknown as Names;
const mockStore = new Map<string, unknown>();
const mockListeners = new Set<() => void>();
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => {
    const { useCallback, useEffect, useState } = jest.requireActual('react');
    const [, redraw] = useState(0);
    useEffect(() => {
      const listener = () => redraw((times: number) => times + 1);
      mockListeners.add(listener);
      return () => void mockListeners.delete(listener);
    }, []);
    const update = useCallback(async (next: (now: unknown) => unknown) => {
      mockStore.set(key, next(mockStore.get(key) ?? initial));
      for (const listener of mockListeners) listener();
    }, [initial, key]);
    return [mockStore.get(key) ?? initial, update, true];
  },
}));
jest.mock('./saved-map', () => ({ lastMap: () => null, savedMap: () => null }));
jest.mock('./trip-piece', () => ({ tellTrips: () => undefined, useTripPiece: () => mockPiece }));
const mockPiece = { bytes: null, save: () => undefined, state: 'none' };
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true }) }));
jest.mock('@/features/data/use-cached-query', () => ({ useCachedAnswer: () => ({ data: undefined }) }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/network', () => ({ useOnline: () => true, wasOnline: () => true }));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true }) }));
const NOW = new Date(2026, 11, 6).getTime();
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 11, 6).getTime() }));

/** The same draws every run. */
let seed = 17;
const draw = () => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
const pick = <T,>(from: readonly T[]) => from[Math.floor(draw() * from.length)]!;
const ASIDE = ['Welcome to your trip.', 'Inclusions', 'Arrive in Jaipur by noon.', 'Notes: carry warm clothes. The hotel is in Jodhpur.', 'Exclusions: flights to Delhi'];
const STOPS = ['08:00 Coaches leave Jaipur', '11:00 Old Tokyo on foot', '15:00 Free time', '17:00 Jodhpur', 'Dinner at the hotel'];
const some = <T,>(from: readonly T[], most: number) => Array.from({ length: Math.floor(draw() * (most + 1)) }, () => pick(from));
/** Any plan there can be: with words before, between and after its days, or none; of no days, one, or a few; as text or as days. */
function anyPlan(version: number): TripDetail['plan'] {
  const count = Math.floor(draw() * 4);
  const days = Array.from({ length: count }, (_, index) => ({ date: `2026-12-0${6 + index}`, day: index + 1 }));
  if (count && draw() < 0.25) {
    return { content: '', days: days.map((day) => ({ ...day, stops: some(STOPS, 3).map((words, id) => ({ endTime: null, id: `s${id}`, mapPlace: null, meetingPoint: null, note: null, place: words.replace(/^\d\d:\d\d /, ''), time: null })), title: pick([null, 'Jaipur']) })), title: 'R', updatedAt: version, version } as unknown as TripDetail['plan'];
  }
  const lines = [...some(ASIDE, 2), ...days.flatMap(({ date, day }) => [`Day ${day} (${date}): ${some(STOPS, 3).join(', ') || 'Free'}.`, ...(draw() < 0.3 ? ['', pick(ASIDE)] : [])]), ...(draw() < 0.4 ? ['', pick(ASIDE)] : [])];
  return { content: `${lines.join('\n')}\nVersion ${version}`, title: 'R', updatedAt: version, version } as unknown as TripDetail['plan'];
}
const detailOf = (plan: TripDetail['plan']) => ({ plan, stays: [{ address: 'Jodhpur', city: null, name: 'Hotel Clarks' }], trip: { destination: 'Rajasthan', travelEndDate: '2026-12-08', travelStartDate: '2026-12-06', tripId: 't' } }) as unknown as TripDetail;
const tripOf = (detail: TripDetail) => ({ destination: 'Rajasthan', hotels: hotelLines(detail.stays), tripId: 't' });

/** The trip's page (`DayPager`), and the plan's: what makes it wait, and its list (`DayPlanList`). */
const useTripPage = (detail: TripDetail) => useTripMap(tripOf(detail), planSchedule(detail.plan, detail.trip, NOW).steps);
function usePlanPage(detail: TripDetail) {
  const ready = usePlacesFirst('t', detail);
  const { steps } = planSchedule(detail.plan, detail.trip, NOW);
  return { map: useTripMap(tripOf(detail), dayPlan(steps, { destination: 'Rajasthan', minutes: 555, phase: 'ongoing' }).days), ready };
}
/** In small steps, as a phone draws. */
const wait = async (ms: number) => {
  for (let at = 0; at < ms; at += 10) await act(async () => jest.advanceTimersByTimeAsync(10));
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it.each([
  ['the trip’s page alone', true, false],
  ['the plan’s page alone', false, true],
  ['the plan’s page over the trip’s', true, true],
])('looks the places up once for each version of a plan: %s', async (_pages, trip, plan) => {
  const wrong: string[] = [];
  const met = { aside: 0, bare: 0, pins: 0 };
  for (let turn = 0; turn < 40; turn += 1) {
    mockStore.clear();
    mockCalls = 0;
    mockTakes = pick([0, 70, 700]);
    const versions = [detailOf(anyPlan(turn * 2)), detailOf(anyPlan(turn * 2 + 1))];
    const pages = [];
    if (trip) pages.push(await renderHook(useTripPage, { initialProps: versions[0]! }));
    if (trip && plan) await wait(pick([0, 300, 1200]));
    const over = plan ? await renderHook(usePlanPage, { initialProps: versions[0]! }) : null;
    let asked = 0;
    let last = '';
    for (const [at, detail] of versions.entries()) {
      if (at) {
        for (const page of pages) await page.rerender(detail);
        await over?.rerender(detail);
      }
      await wait(1800);
      const { steps } = planSchedule(detail.plan, detail.trip, NOW);
      const { aside, days } = tripToPlace(steps, 'Rajasthan');
      // A version whose words for the map are the last one's is no other.
      const words = JSON.stringify([aside, days]);
      asked += days.length && words !== last ? 1 : 0;
      if (days.length) last = words;
      if (mockCalls !== asked) wrong.push(`${turn}.${at}: ${mockCalls} look-ups for ${asked}: ${detail.plan!.content}`);
      const kept = (mockStore.get('trips:places') as Record<string, { places: object }> | undefined)?.t?.places ?? {};
      for (const { places } of [...pages.map(({ result }) => result.current), ...(over ? [over.result.current.map] : [])]) if (days.length && JSON.stringify(places) !== JSON.stringify(kept)) wrong.push(`${turn}.${at}: other places on one page`);
      if (over && !over.result.current.ready) wrong.push(`${turn}.${at}: the plan still waits`);
      met.aside += aside?.length ? 1 : 0;
      met.bare += days.length ? 0 : 1;
      met.pins += Object.keys(kept).length ? 1 : 0;
    }
    await over?.unmount();
    for (const page of pages) await page.unmount();
  }
  expect(wrong).toEqual([]);
  expect(met.aside).toBeGreaterThan(20);
  expect(met.pins).toBeGreaterThan(20);
}, 60_000);
