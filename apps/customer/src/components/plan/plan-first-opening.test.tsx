import type { TripDetail } from '@citius/backend/customer';
import { customerTheme, ThemeProvider } from '@citius/ui';
import { act, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import PlanScreen from '@/app/trip/[id]/plan';
import type { Names } from '@/features/map/place';
import { all, type Drawn, layOut, wordsOf } from '@/test/touch';

import { LONGEST_WAIT } from './use-places-first';

/** A plan opened for the first time, when where its stops are is still to be looked up, beside the same plan opened again. */

const DETAIL = {
  announcements: [],
  contacts: [],
  documents: [],
  me: null,
  minors: [],
  plan: {
    content: ['Day 1 (2026-12-06): 08:00 Coaches leave Jaipur, 11:00 Gulmarg gondola to Kongdoori, 15:00 Free time.', 'Day 2 (2026-12-07): 09:00 Old Tokyo on foot, 12:00 India Gate, 17:00 Jodhpur'].join('\n'),
    title: 'Rajasthan',
    updatedAt: 1,
    version: 1,
  },
  trip: { cover: null, destination: 'Rajasthan', groupName: 'Rao family', jobCode: 'J1', minorCount: 0, phase: 'ongoing', role: 'traveller', travelEndDate: '2026-12-07', travelStartDate: '2026-12-06', travellerName: 'Asha', tripId: 'trip-1' },
  updatedAt: 0,
} as unknown as TripDetail;

const place = (name: string, lat: number, lng: number, kind: 'area' | 'town', plain: string) => ({ area: '24', country: 'IN', id: lat, kind, lat, lng, name, plain, rank: 60, short: null, sorts: 0, sure: true }) as const;
const NAMES = new Map([
  ['rjstn', [place('Rajasthan', 26, 74, 'area', 'rajasthan')]],
  ['jpr', [place('Jaipur', 26.915, 75.82, 'town', 'jaipur')]],
  ['jdpr', [place('Jodhpur', 26.29, 73.02, 'town', 'jodhpur')]],
]) as unknown as Names;
/** How long the list of places takes to answer; null: it never does. */
let mockTakes: number | null = 0;
jest.mock('@/features/map/places-list', () => ({
  findNames: () => new Promise((resolve) => (mockTakes === null ? undefined : setTimeout(() => resolve(mockNames()), mockTakes))),
  PLACES_VERSION: 'list-1',
}));
const mockNames = () => NAMES;
const mockStore = new Map<string, unknown>();
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => {
    const { useCallback, useEffect, useState } = jest.requireActual('react');
    const [, draw] = useState(0);
    useEffect(() => {
      const listener = () => draw((times: number) => times + 1);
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
const mockListeners = new Set<() => void>();
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'trip-1' }), usePathname: () => '/trip/trip-1/plan' }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: () => ({ offline: false, trip: { data: mockDetail(), savedAt: null, status: 'live' } }) }));
const mockDetail = () => DETAIL;
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true, offline: false }) }));
jest.mock('@/features/data/use-cached-query', () => ({ useCachedAnswer: () => ({ data: undefined }) }));
jest.mock('@/features/map/trip-piece', () => ({}));
jest.mock('@/features/map/map-built', () => ({ MAP_BUILT: false }));
jest.mock('@/components/journeys/animated-list', () => {
  const RN = jest.requireActual('react-native');
  return {
    AnimatedFlashList: ({ ListHeaderComponent, data, horizontal, keyExtractor, renderItem }: any) => (
      <RN.View testID={horizontal ? 'pager' : 'list'}>
        {ListHeaderComponent}
        {data.map((item: unknown, index: number) => <RN.View key={keyExtractor(item)}>{renderItem({ index, item })}</RN.View>)}
      </RN.View>
    ),
  };
});
jest.mock('@citius/core/clock', () => {
  const now = new Date(2026, 11, 6, 9, 15).getTime();
  return { ...jest.requireActual('@citius/core/clock'), useClock: (_resolution: string, select: (time: number) => unknown) => select(now), useNow: () => now, useToday: () => new Date(2026, 11, 6).getTime() };
});

const before = Dimensions.get('window');
beforeEach(async () => {
  jest.useFakeTimers();
  mockStore.clear();
  const window = { fontScale: 1, height: 874, scale: 3, width: 402 };
  await act(async () => Dimensions.set({ screen: window, window }));
});
afterEach(() => jest.useRealTimers());
afterAll(() => act(async () => Dimensions.set({ screen: before, window: before })));
const wait = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
const open = () => render(<ThemeProvider theme={customerTheme}><PlanScreen /></ThemeProvider>);
const picture = () => screen.toJSON() as unknown as Drawn;
/** Every row of the plan's list: what it says, and where it stands. */
const rows = (drawn: Drawn) => all(layOut([{ drawn, fontScale: 1, width: 402 }])[0]!).find((one) => one.drawn.props.testID === 'list')!.children.map(({ box, drawn: row }) => [wordsOf(row), ...box]);
/** The words there are for a finger: a button that cannot be seen is a strip of blank room. */
const unseen = (drawn: Drawn): number => (drawn.props.importantForAccessibility === 'no-hide-descendants' && wordsOf(drawn) === 'Map' ? 1 : 0) + (drawn.children ?? []).reduce((sum, child) => sum + (typeof child === 'string' ? 0 : unseen(child)), 0);

it.each([0, 200, 900])('is the same the first time as the second, and nothing on it moves, when its places take %i ms', async (takes) => {
  mockTakes = takes;
  await open();
  // Nothing of the plan stands before it is known, so nothing that is looked at can move.
  if (takes) expect(screen.queryByTestId('list')).toBeNull();
  await wait(takes + 20);
  const first = rows(picture());
  expect(unseen(picture())).toBe(0);
  expect(screen.getAllByRole('button', { name: /in Maps$/ })).toHaveLength(2);
  await wait(10_000);
  expect(rows(picture())).toEqual(first);
  await screen.unmount();
  mockTakes = null;
  await open();
  expect(rows(picture())).toEqual(first);
  await wait(10_000);
  expect(rows(picture())).toEqual(first);
});

it('does not wait for ever, and then too nothing moves when the places come after all', async () => {
  mockTakes = 4000;
  await open();
  await wait(LONGEST_WAIT - 100);
  expect(screen.queryByTestId('list')).toBeNull();
  await wait(200);
  const first = rows(picture()).map(([, ...box]) => box);
  await wait(10_000);
  expect(screen.getAllByRole('button', { name: /in Maps$/ }).length).toBeGreaterThan(0);
  expect(rows(picture()).map(([, ...box]) => box)).toEqual(first);
});
