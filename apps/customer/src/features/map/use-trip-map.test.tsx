import { act, renderHook } from '@testing-library/react-native';

import { CACHE_SHAPE } from '@citius/data/src/cached/cached-result';

import type { PlanStep } from '@/features/plan/day-plan';

import type { Names } from './place';
import { lastMap, savedMap } from './saved-map';
import { squaresOfTrip } from './trip-map';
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
jest.mock('./saved-map', () => ({ lastMap: jest.fn(() => null), savedMap: jest.fn(() => null) }));
let mockLive = true;
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: mockLive }) }));
/** The piece from our own server, by the trip, its squares, and whether the server may be asked. */
const mockPiece = jest.fn();
const mockPieceNow = { bytes: null, save: () => {}, state: 'none' };
const mockTrips = jest.fn();
jest.mock('./trip-piece', () => ({ tellTrips: (trips: unknown) => mockTrips(trips), useTripPiece: (...asked: unknown[]) => (mockPiece(...asked), mockPieceNow) }));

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
  mockLive = true;
  jest.mocked(savedMap).mockReturnValue(null);
  jest.mocked(lastMap).mockReturnValue(null);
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

  it('draws from the same place for as long as it is open: not the clock, not a copy saved meanwhile changes it', async () => {
    const { rerender, result } = await renderHook(({ plan }: { plan: PlanStep[] }) => useTripMap(TRIP, plan), { initialProps: { plan: PLAN } });
    await wait(400);
    expect(result.current).toMatchObject({ from: null, ready: true });
    // The copy is whole now, and the clock makes the steps anew each minute.
    jest.mocked(savedMap).mockReturnValue({ tiles: 't' });
    for (let minute = 0; minute < 3; minute += 1) {
      await rerender({ plan: steps('Hawa Mahal visit, Jaipur') });
      expect(result.current.from).toBeNull();
    }
    // Opened again, it draws from the copy, from the first frame.
    const again = await open();
    expect(again.result.current).toMatchObject({ from: { tiles: 't' }, ready: true });
    const { from } = again.result.current;
    await wait(60_000);
    expect(again.result.current.from).toBe(from);
  });

  it('takes a copy that came meanwhile only when it is told to, and only a whole one', async () => {
    const { rerender, result } = await renderHook(({ plan }: { plan: PlanStep[] }) => useTripMap(TRIP, plan), { initialProps: { plan: PLAN } });
    await wait(400);
    await act(async () => result.current.takeCopy());
    expect(result.current.from).toBeNull();
    jest.mocked(savedMap).mockReturnValue({ tiles: 't' });
    await act(async () => result.current.takeCopy());
    expect(result.current).toMatchObject({ check: false, from: { tiles: 't' } });
    const { from } = result.current;
    await rerender({ plan: steps('Hawa Mahal visit, Jaipur') });
    expect(result.current.from).toBe(from);
  });

  it('reads the copy by another function once it has come, so that a large map that found none asks again', async () => {
    const before = mockPieceNow;
    const { rerender, result } = await renderHook(({ plan }: { plan: PlanStep[] }) => useTripMap(TRIP, plan), { initialProps: { plan: PLAN } });
    await wait(400);
    const { keptAt } = result.current;
    await rerender({ plan: PLAN });
    expect(result.current.keptAt).toBe(keptAt);
    try {
      mockPieceNow = { ...before, state: 'saved' };
      await rerender({ plan: PLAN });
      expect(result.current.keptAt).not.toBe(keptAt);
    } finally {
      mockPieceNow = before;
    }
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
    jest.mocked(savedMap).mockReturnValue({ tiles: 't' });
    expect((await open()).result.current).toMatchObject({ check: false, from: { tiles: 't' }, ready: true });
  });

  it('goes on from the copy when the line is lost, for the days not seen yet, and stays there', async () => {
    const { rerender, result } = await open();
    await wait(400);
    // No copy, and the line goes and comes.
    for (const online of [false, true]) {
      mockNet = { online, type: online ? 'CELLULAR' : 'NONE' };
      await rerender({});
      expect(result.current.from).toBeNull();
    }
    // It came while the page was open.
    jest.mocked(savedMap).mockReturnValue({ tiles: 't' });
    await rerender({});
    expect(result.current.from).toBeNull();
    mockNet = { online: false, type: 'NONE' };
    await rerender({});
    const { from } = result.current;
    expect(from).toMatchObject({ tiles: 't' });
    expect(result.current.check).toBe(false);
    mockNet = { online: true, type: 'WIFI' };
    await rerender({});
    expect(result.current.from).toBe(from);
  });

  it('draws a plan that has changed from the copy of the last only with no line, and then looks for places that are not in it', async () => {
    const first = await open();
    await wait(400);
    await first.unmount();
    jest.mocked(lastMap).mockReturnValue({ tiles: 'older' });
    expect((await open()).result.current).toMatchObject({ check: false, from: null, ready: true });
    mockNet = { online: false, type: 'NONE' };
    expect((await open()).result.current).toMatchObject({ check: true, from: { tiles: 'older' }, ready: true });
  });

  it('asks for the one list of squares of the trip, and draws from no other', async () => {
    const { result } = await open();
    await wait(400);
    const [trip, squares, asks] = mockPiece.mock.lastCall!;
    expect([trip, asks]).toEqual(['t1', true]);
    expect(squares.length).toBeGreaterThan(5);
    expect(squares).toEqual(squaresOfTrip(PLAN, result.current.places));
    const drawnFrom = jest.mocked(savedMap).mock.lastCall![1];
    expect(drawnFrom.length).toBeGreaterThan(0);
    for (const { x, y, z } of drawnFrom) expect(squares).toContain(`${z}/${x}/${y}`);
    expect(result.current.piece).toBe(mockPieceNow);
  });

  it('tells of the traveller’s trips, so that the map of the one under way stays', async () => {
    await open();
    expect(mockTrips).not.toHaveBeenCalled();
    const trips = [{ phase: 'ongoing', tripId: 't9' }];
    mockStore.set('trips:list', { savedAt: 1, shape: CACHE_SHAPE, value: trips });
    await open();
    expect(mockTrips).toHaveBeenCalledWith(trips);
  });

  it('asks nobody with no line, no sign-in, or for a trip that is over', async () => {
    const asks = () => mockPiece.mock.lastCall![2];
    mockNet = { online: false, type: 'NONE' };
    await open();
    expect(asks()).toBe(false);
    mockNet = { online: true, type: 'WIFI' };
    mockLive = false;
    await open();
    expect(asks()).toBe(false);
    mockLive = true;
    await open(steps('Hawa Mahal visit', 'done'));
    expect(asks()).toBe(false);
    await open();
    expect(asks()).toBe(true);
  });

  it('asks whether there is a map to see only with no line and nothing kept', async () => {
    expect((await open()).result.current.check).toBe(false);
    mockNet = { online: false, type: 'NONE' };
    expect((await open()).result.current.check).toBe(true);
    jest.mocked(savedMap).mockReturnValue({ tiles: 't' });
    expect((await open()).result.current.check).toBe(false);
  });
});
