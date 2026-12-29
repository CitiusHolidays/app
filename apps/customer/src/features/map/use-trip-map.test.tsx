import { act, renderHook } from '@testing-library/react-native';

import type { PlanStep } from '@/features/plan/day-plan';

import type { Names } from './place';
import { savedMap } from './saved-map';
import { useTripMap } from './use-trip-map';

const mockStore = new Map<string, unknown>();
let mockNet = { online: true, type: 'WIFI' };
const mockFind = jest.fn(async (): Promise<Names> => mockNames);
let mockNames: Names = new Map();
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => {
    const { useCallback, useState } = jest.requireActual('react');
    const [value, setValue] = useState(mockStore.get(key) ?? initial);
    const update = useCallback(
      async (next: unknown) => {
        const made = typeof next === 'function' ? next(mockStore.get(key) ?? initial) : next;
        mockStore.set(key, made);
        setValue(made);
      },
      [initial, key],
    );
    return [value, update, true];
  },
}));
let mockLast = true;
jest.mock('@/lib/network', () => ({ useOnline: () => mockNet.online, wasOnline: () => mockLast }));
jest.mock('expo-network', () => ({ useNetworkState: () => (mockNet.type === 'UNKNOWN' ? {} : { isConnected: mockNet.online, type: mockNet.type }) }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('./places-list', () => ({ findNames: () => mockFind(), PLACES_VERSION: 'list-1' }));
/** Whatever would bring a map to the phone. */
const mockTaken = jest.fn(async () => true);
jest.mock('./saved-map', () => ({ savedMap: jest.fn(() => null), saveMap: () => mockTaken() }));

const place = (name: string, lat: number, lng: number, kind: 'area' | 'sight' | 'town', plain: string) => ({ area: '24', country: 'IN', id: lat, kind, lat, lng, name, plain, rank: 60, short: null, sorts: 2048, sure: true }) as const;
const NAMES: Names = new Map([
  ['rjstn', [place('Rajasthan', 26, 74, 'area', 'rajasthan')]],
  ['jpr', [place('Jaipur', 26.915, 75.82, 'town', 'jaipur')]],
  ['hvml', [place('Hawa Mahal', 26.924, 75.8267, 'sight', 'hawamahal')]],
]);
const steps = (text: string, state: PlanStep['state'] = 'upcoming'): PlanStep[] => [{ date: 0, dayLabel: 'Day 1', key: 'day-1-0', state, text }];
const TRIP = { destination: 'Rajasthan', hotels: '', tripId: 't1' };
const PLAN = steps('Hawa Mahal visit, Jaipur');
const open = (plan = PLAN) => renderHook(() => useTripMap(TRIP, plan));
const wait = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockStore.clear();
  mockNames = NAMES;
  mockNet = { online: true, type: 'WIFI' };
  jest.mocked(savedMap).mockReturnValue(null);
});
afterEach(() => jest.useRealTimers());

describe('the map of a trip', () => {
  it('looks the places up once the page stands, and never again for the same plan', async () => {
    const first = await open();
    expect(mockFind).not.toHaveBeenCalled();
    await wait(400);
    // The sight has no pin, and its button looks for it in the town it is in.
    expect(first.result.current.places['day-1-0-0']).toMatchObject({ lat: 26.915, loose: true, name: 'Jaipur', said: ['Jaipur', 'Rajasthan'] });
    expect(first.result.current.whole).toMatchObject([{ name: 'Jaipur' }]);
    await first.unmount();
    const again = await open();
    // There from the first frame, offline too.
    expect(again.result.current.places['day-1-0-0']).toMatchObject({ name: 'Jaipur' });
    await wait(400);
    expect(mockFind).toHaveBeenCalledTimes(1);
  });

  it('shows nothing that an earlier version of the app kept: a sight’s pin by other rules, or another town', async () => {
    const first = await open();
    await wait(400);
    const [kept] = Object.values(mockStore.get('trips:places') as Record<string, { asked: string }>);
    await first.unmount();
    mockStore.set('trips:places', { t1: { asked: `${kept!.asked}0`, places: { 'day-1-0-0': { lat: 26.924, lng: 75.8267, name: 'Hawa Mahal' } } } });
    const later = await open();
    expect(later.result.current).toMatchObject({ places: {}, whole: [] });
    await wait(400);
    expect(later.result.current.places['day-1-0-0']).toMatchObject({ name: 'Jaipur' });
  });

  it('shows no old pin for a plan that has changed', async () => {
    const first = await open();
    await wait(400);
    await first.unmount();
    const changed = await open(steps('Free day'));
    expect(changed.result.current.places).toEqual({});
    await wait(400);
    expect(changed.result.current.places).toEqual({});
  });

  it('draws from the same place for as long as it is open: not the clock, not a copy saved meanwhile, not a lost line changes it', async () => {
    const { rerender, result } = await renderHook(({ plan }: { plan: PlanStep[] }) => useTripMap(TRIP, plan), { initialProps: { plan: PLAN } });
    await wait(400);
    expect(result.current).toMatchObject({ from: null, ready: true });
    // The copy is whole now, and the clock makes the steps anew each minute.
    jest.mocked(savedMap).mockReturnValue({ letters: 'l', tiles: 't' });
    for (let minute = 0; minute < 3; minute += 1) {
      await rerender({ plan: steps('Hawa Mahal visit, Jaipur') });
      expect(result.current.from).toBeNull();
    }
    mockNet = { online: false, type: 'NONE' };
    await rerender({ plan: steps('Hawa Mahal visit, Jaipur') });
    expect(result.current.from).toBeNull();
    // Opened again, it draws from the copy, from the first frame.
    const again = await open();
    expect(again.result.current).toMatchObject({ from: { tiles: 't' }, ready: true });
    const { from } = again.result.current;
    await wait(60_000);
    expect(again.result.current.from).toBe(from);
  });

  it('goes by the last known line for the moment in which the phone has not said', async () => {
    mockNet = { online: true, type: 'UNKNOWN' };
    mockLast = false;
    try {
      expect((await open()).result.current.ready).toBe(false);
    } finally {
      mockLast = true;
    }
  });

  it('has something to draw from only with a line, or a whole copy on the phone', async () => {
    expect((await open()).result.current).toMatchObject({ from: null, ready: true });
    mockNet = { online: false, type: 'NONE' };
    expect((await open()).result.current).toMatchObject({ check: true, from: null, ready: false });
    jest.mocked(savedMap).mockReturnValue({ letters: 'l', tiles: 't' });
    expect((await open()).result.current).toMatchObject({ check: false, from: { tiles: 't' }, ready: true });
  });

  it('brings no map to the phone by itself: not at a start, not once it was seen, not on wifi, not when the line comes back', async () => {
    const before = globalThis.fetch;
    const fetched = jest.fn(async () => Promise.reject(new TypeError('Network request failed')));
    globalThis.fetch = fetched as unknown as typeof fetch;
    try {
      for (const type of ['WIFI', 'CELLULAR']) {
        mockNet = { online: true, type };
        const { rerender, result, unmount } = await open();
        await wait(400);
        // As the page says it, if there is anyone to tell.
        await act(async () => (result.current as { onDrawn?: () => void }).onDrawn?.());
        await wait(60_000);
        mockNet = { online: false, type: 'NONE' };
        await rerender({});
        await wait(1000);
        mockNet = { online: true, type };
        await rerender({});
        await wait(600_000);
        await unmount();
      }
      expect(mockTaken).not.toHaveBeenCalled();
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = before;
    }
  });

  it('asks whether there is a map to see only with no line and nothing kept', async () => {
    expect((await open()).result.current.check).toBe(false);
    mockNet = { online: false, type: 'NONE' };
    expect((await open()).result.current.check).toBe(true);
    jest.mocked(savedMap).mockReturnValue({ letters: 'l', tiles: 't' });
    expect((await open()).result.current.check).toBe(false);
  });
});
