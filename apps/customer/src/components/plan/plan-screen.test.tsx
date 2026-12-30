import type { TripDetail } from '@citius/backend/customer';
import { customerDarkTheme, customerTheme, space, themeForScript, ThemeProvider } from '@citius/ui';
import { haptic } from '@citius/ui/src/haptics';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Linking, StyleSheet } from 'react-native';

import PlanScreen from '@/app/trip/[id]/plan';
import type { StopMapProps } from '@/components/map/stop-map';
import { onScreen } from '@/features/map/camera';
import { MAP_CREDIT } from '@/features/map/style';
import type { SavedMap } from '@/features/map/saved-map';
import type { PlanRow } from '@/features/plan/day-plan';
import type { TripMap } from '@/features/map/use-trip-map';
import { all, type Drawn, finger, layOut, taker } from '@/test/touch';

const PLAN = [
  'Day 1 (2026-12-06): Arrival in Jaipur. Traditional welcome.',
  'Day 2 (2026-12-07): 08:30 Amber Fort (elephant ride optional), 13:00 Lunch at the hotel; 15:30 Hawa Mahal visit.',
  'Day 3 (2026-12-08): Check-in at Hotel Clarks Amer',
].join('\n');

const DETAIL: TripDetail = {
  announcements: [],
  contacts: [],
  documents: [],
  me: null,
  minors: [],
  plan: { content: PLAN, title: 'Jaipur offsite', updatedAt: new Date(2026, 11, 1).getTime(), version: 2 },
  trip: {
    cover: null,
    destination: 'Jaipur',
    groupName: 'Acme · Jaipur offsite',
    jobCode: 'J1',
    minorCount: 0,
    phase: 'ongoing',
    role: 'traveller',
    travelEndDate: '2026-12-08',
    travelStartDate: '2026-12-06',
    travellerName: 'Asha',
    tripId: 'trip-1',
  },
  updatedAt: 0,
};

let mockTrip: { data: TripDetail | null | undefined; savedAt: number | null; status: string } = { data: DETAIL, savedAt: null, status: 'live' };
let mockOffline = false;
let mockRouteId = 'trip-1';

let mockPath = '/trip/trip-1/plan';
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: mockRouteId }), usePathname: () => mockPath }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
// No specimen seed is picked: only a `seed-` trip id draws seeded data.
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ offline: mockOffline }) }));
jest.mock('@/features/trips/use-trips', () => ({ useTrip: () => mockTrip, useTrips: () => ({ data: undefined, savedAt: null, status: 'loading' }) }));
// The map itself is native: what it is told stands in for it.
const mockMap = jest.fn();
const mockKept = jest.fn((): SavedMap | null => null);
const mockNoMap: TripMap = { check: false, from: null, keptAt: mockKept, known: false, online: true, piece: { bytes: null, save: jest.fn(), state: 'none' }, places: {}, ready: true, takeCopy: jest.fn(), whole: [] };
let mockTripMap = mockNoMap;
jest.mock('@/features/map/map-built', () => ({ MAP_BUILT: true }));
jest.mock('@/features/map/use-trip-map', () => ({ useTripMap: () => mockTripMap }));
/** Each map made, and each taken away. */
const mockLives = jest.fn();
jest.mock('@/components/map/lazy-map', () => ({
  LazyMap: (props: unknown) => {
    mockMap(props);
    jest.requireActual('react').useEffect(() => {
      mockLives('made');
      return () => mockLives('gone');
    }, []);
    return null;
  },
}));
/** Where the cards begin, each time the pager is drawn. */
const mockStarts: number[] = [];
const mockScrollToIndex = jest.fn();
const mockScrollToOffset = jest.fn();
/** As FlashList is in its first picture: nothing in it, as it has not measured itself. */
let mockNewListEmpty = false;
let mockFill = () => {};
/** The plan's own list, as last drawn. */
let mockList: { data: PlanRow[]; onViewableItemsChanged: (seen: { viewableItems: unknown[] }) => void } = { data: [], onViewableItemsChanged: () => {} };
// Jest lays nothing out, so the virtualised lists would mount a row or two: every row here, in order.
jest.mock('@/components/journeys/animated-list', () => {
  const { View } = jest.requireActual('react-native');
  const { useEffect, useImperativeHandle, useState } = jest.requireActual('react');
  return {
    AnimatedFlashList: ({ ListHeaderComponent, contentContainerStyle, data, horizontal, initialScrollIndex, keyExtractor, onLoad, onViewableItemsChanged, ref, renderItem }: any) => {
      const [empty, setEmpty] = useState(horizontal && mockNewListEmpty);
      if (horizontal) mockFill = () => setEmpty(false);
      else mockList = { data, onViewableItemsChanged };
      // Said once it has drawn its first rows, at the row it opens on.
      useEffect(() => {
        if (!empty) onLoad?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [empty]);
      // The plan's list says which row is in sight as it opens.
      useEffect(() => {
        const index = initialScrollIndex ?? 0;
        if (!horizontal && data[index]) onViewableItemsChanged({ viewableItems: [{ index, isViewable: true, item: data[index] }] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      useImperativeHandle(ref, () => ({ scrollToIndex: mockScrollToIndex, scrollToOffset: mockScrollToOffset }));
      if (horizontal) mockStarts.push(contentContainerStyle.paddingLeft);
      return (
        <View style={horizontal ? { flexDirection: 'row' } : undefined} testID={horizontal ? 'pager' : 'list'}>
          {ListHeaderComponent}
          {(empty ? [] : data).map((item: unknown, index: number) => (
            <View key={keyExtractor(item)}>{renderItem({ index, item })}</View>
          ))}
        </View>
      );
    },
  };
});
// 10:15 on Monday 7 December, the trip's second day.
jest.mock('@citius/core/clock', () => {
  const now = new Date(2026, 11, 7, 10, 15).getTime();
  return {
    ...jest.requireActual('@citius/core/clock'),
    useClock: (_resolution: string, select: (time: number) => unknown) => select(now),
    useNow: () => now,
    useToday: () => new Date(2026, 11, 7).getTime(),
  };
});

const jestWindow = Dimensions.get('window');
/** A phone's window; Jest's own is at double text size. */
const atPhone = (phone: { fontScale: number; height?: number; width?: number }) => {
  const window = { height: 874, scale: 3, width: 402, ...phone };
  return act(async () => Dimensions.set({ screen: window, window }));
};

type Instance = ReturnType<typeof screen.getByText>;
/** Every mocked host view shares these. */
const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };

let look = customerTheme;
const page = () => (
  <ThemeProvider theme={look}>
    <PlanScreen />
  </ThemeProvider>
);
const show = () => render(page());
const JAIPUR = { lat: 26.915, lng: 75.82, loose: true, name: 'Jaipur', said: ['Jaipur', ''] } as const;

afterAll(() => atPhone(jestWindow));
beforeEach(async () => {
  await atPhone({ fontScale: 1 });
  jest.clearAllMocks();
  mockTrip = { data: DETAIL, savedAt: null, status: 'live' };
  mockOffline = false;
  mockRouteId = 'trip-1';
  mockTripMap = mockNoMap;
});

/** The second day's stops as the plan text keys them: the fort, lunch, the palace. */
const FORT = { lat: 26.9859, lng: 75.8507, name: 'Amber Fort' };
const PALACE = { lat: 26.924, lng: 75.8267, name: 'Hawa Mahal' };
const PLACES = { 'day-2-1-0': FORT, 'day-2-1-2': PALACE };
/** The cards 153 high, as they are laid out, under 148 of open map, on the 402-wide phone. */
const CARDS = { height: 153, width: 370, x: 0, y: 0 };
const MAP_SIZE = { height: 148 + space.sm + CARDS.height + 20 + space.xs, width: 402 - customerTheme.frame * 2 + space.xs * 2 };
/** The map as last told, once its place on the page is measured. */
const mapNow = () => mockMap.mock.lastCall![0] as StopMapProps;
const layCards = (height = CARDS.height) => fireEvent(screen.getAllByTestId('pager-card')[0]!, 'layout', { nativeEvent: { layout: { ...CARDS, height } } });
const mapHeight = () => (StyleSheet.flatten(theMap()!.props.style) as { height: number }).height;
const theMap = () => screen.queryByTestId('stop-map', { includeHiddenElements: true });
const panel = () => StyleSheet.flatten(screen.getByTestId('map-panel').props.style);
/** The plan with its map drawn. */
const showMap = async () => {
  mockTripMap = { ...mockNoMap, places: PLACES };
  await show();
  await layCards();
  await act(async () => mapNow().onDrawn!());
};
const openMap = () => screen.getByRole('button', { name: /^Map\. Stop 1 of 3/ });
const PANEL_LEFT = customerTheme.frame - space.xs;
const tapAt = (point: { x: number; y: number }) => fireEvent.press(openMap(), { nativeEvent: { locationY: point.y, pageX: PANEL_LEFT + point.x } });

describe('the day plan', () => {
  it("names today and the next stop in the bar, and leads today's stops with the one now and the next", async () => {
    await show();
    expect(screen.getAllByText(/^Day 2 · Mon/)).toHaveLength(2);
    expect(screen.getByRole('header', { name: /^Day 2 · / })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' })).toBeOnTheScreen();
    // 08:30 Amber Fort has begun and 13:00 lunch has not: the fort is now, lunch is up next.
    const list = within(screen.getByTestId('list'));
    expect(list.getByText('Now')).toBeOnTheScreen();
    expect(list.getByText('Up next')).toBeOnTheScreen();
    expect(list.getByText('Amber Fort')).toBeOnTheScreen();
    expect(list.getByText('elephant ride optional')).toBeOnTheScreen();
  });

  it.each([
    ['Japan', 'Rao family · Japan', 'Rao family'],
    ['', 'Rao family · Japan', 'Rao family'],
    ['Cherry blossom tour', 'Rao family · Japan', 'Rao family · Japan'],
  ])('says over the title "%s" of %s what the title does not', async (title, groupName, shown) => {
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, title }, trip: { ...DETAIL.trip, destination: 'Japan', groupName } }, savedAt: null, status: 'live' };
    await show();
    expect(screen.getByText(title || 'Japan')).toBeOnTheScreen();
    expect(screen.getByText(/^Rao family/)).toHaveTextContent(shown);
  });

  it("draws the plan's own days: titles, meeting points, and the maps words as sent", async () => {
    const stop = { endTime: null, id: 's', mapPlace: null, meetingPoint: null, note: null, time: null };
    mockTrip = {
      data: {
        ...DETAIL,
        plan: {
          ...DETAIL.plan!,
          days: [
            { date: '2026-12-06', day: 1, stops: [], title: 'Arrival' },
            { date: '2026-12-07', day: 2, stops: [{ ...stop, mapPlace: 'Amer Fort', meetingPoint: 'Hotel lobby', place: 'Fort visit', time: '11:00' }, { ...stop, id: 't', place: 'Hawa Mahal' }], title: 'Amer' },
          ],
        },
      },
      savedAt: null,
      status: 'live',
    };
    mockTripMap = { ...mockNoMap, places: { 'day-2-1-s': JAIPUR } };
    await show();
    const list = within(screen.getByTestId('list'));
    for (const words of ['Arrival', 'Amer', 'Fort visit', 'Meet at: Hotel lobby']) expect(list.getByText(words)).toBeOnTheScreen();
    expect(list.queryByText('Traditional welcome')).toBeNull();
    expect(screen.getByRole('button', { name: 'Next stop: 11:00 · Fort visit' })).toBeOnTheScreen();
    expect(within(screen.getByTestId('pager')).getByText('Meet at: Hotel lobby')).toBeOnTheScreen();
    // The text names a place, but the server sent no map words for it.
    expect(screen.queryByRole('button', { name: 'Find Hawa Mahal in Maps' })).toBeNull();
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    fireEvent.press(screen.getByRole('button', { name: 'Find Fort visit in Maps' }));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/query=Amer%20Fort%2C%20Jaipur&center=26\.91500,75\.82000|q=Amer%20Fort%2C%20Jaipur&sll=26\.91500,75\.82000/)));
    openURL.mockRestore();
  });

  it('keeps the next stop on today while a stop with no time is still to come', async () => {
    mockTrip = {
      data: {
        ...DETAIL,
        plan: { ...DETAIL.plan!, content: 'Day 1: Arrival.\nDay 2: Dealers conference at the hotel ballroom, 09:30 to 13:00. Evening beach dinner.\nDay 3: Nusa Penida day cruise.' },
        trip: { ...DETAIL.trip, destination: 'Bali' },
      },
      savedAt: null,
      status: 'live',
    };
    mockTripMap = { ...mockNoMap, places: { 'day-3-2-0': { lat: -8.7, lng: 115.4, loose: true, name: 'Sampalan', said: ['Sampalan', 'Bali'] } } };
    await show();
    const list = within(screen.getByTestId('list'));
    expect(list.getByText('Dealers conference at the hotel ballroom')).toBeOnTheScreen();
    expect(list.getByText('09:30–13:00')).toBeOnTheScreen();
    expect(list.getByText('Now')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next stop: Evening beach dinner' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find Dealers conference at the hotel ballroom in Maps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Find Evening beach dinner in Maps' })).toBeNull();
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    fireEvent.press(screen.getByRole('button', { name: 'Find Nusa Penida day cruise in Maps' }));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/Nusa%20Penida%2C%20Sampalan%2C%20Bali/)));
    openURL.mockRestore();
  });

  it('offers the maps app only for a stop that names a place, in a town that is certain', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockTripMap = { ...mockNoMap, places: { 'day-2-1-1': JAIPUR, 'day-2-1-2': JAIPUR } };
    await show();
    expect(screen.queryByRole('button', { name: 'Find Amber Fort in Maps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Find Lunch at the hotel in Maps' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Find Hawa Mahal visit in Maps' }));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith(expect.stringContaining('Hawa%20Mahal%2C%20Jaipur')));
    openURL.mockRestore();
  });

  it("pages today's stops on the map, a pin with its own number for each that has a place, opening on the stop now", async () => {
    await showMap();
    const pager = within(screen.getByTestId('pager'));
    expect(mapNow().at).toBe('day-2-1-0');
    expect(mapNow().stops.map(({ key, look, number }) => ({ key, look, number }))).toEqual([
      { key: 'day-2-1-0', look: 'live', number: 1 },
      { key: 'day-2-1-2', look: 'ahead', number: 3 },
    ]);
    expect(pager.getByText('08:30')).toBeOnTheScreen();
    expect(pager.getByText('Now')).toBeOnTheScreen();
    expect(pager.getByText('Up next')).toBeOnTheScreen();
    // The bar names the day: a card says it only aloud.
    expect(pager.queryByText(/Day 2/)).toBeNull();
    expect(pager.getByRole('button', { name: /^Amber Fort, Day 2, 08:30, Now/ })).toBeOnTheScreen();
    // Not yesterday's or tomorrow's stops.
    expect(pager.queryByText('Arrival in Jaipur')).toBeNull();
  });

  it('gives a stop card’s name a third line where nothing but its time stands under it, at the same height', async () => {
    const long = 'Shalimar Bagh and Nishat Bagh with the whole group';
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, content: `Day 1 (2026-12-06): Arrival.\nDay 2 (2026-12-07): 08:30 Amber Fort, 13:00 Lunch, 15:30 ${long}; 17:30 ${long} (bring a shawl)` } }, savedAt: null, status: 'live' };
    await show();
    const names = within(screen.getByTestId('pager')).getAllByText(long);
    expect(names.map(({ props }) => props.numberOfLines)).toEqual([3, 2]);
    const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: 1, width: 402 }]);
    const cards = all(root!).filter(({ drawn }) => drawn.props.testID === 'pager-card').map(({ children }) => children[0]!.box[3]);
    expect(cards[2]).toBe(148);
  });

  it("draws each stop card in the kit's navy map card", async () => {
    await show();
    let card: Instance | null = within(screen.getByTestId('pager')).getByText('08:30');
    while (card && !StyleSheet.flatten(card.props.style)?.boxShadow) card = card.parent;
    expect(StyleSheet.flatten(card?.props.style)).toMatchObject({
      // Solid: under glass the map's own names stood among the card's words.
      backgroundColor: customerTheme.color.navy,
      borderRadius: customerTheme.radius.inner,
      boxShadow: 'inset 0px 0px 0px 1px rgba(255, 255, 255, 0.08)',
    });
  });

  it('takes no touch on the map itself, and gives a screen reader its stops in order in one button', async () => {
    await showMap();
    const map = screen.getByTestId('map-box', { includeHiddenElements: true });
    expect(map.props.pointerEvents).toBe('none');
    expect(screen.queryByTestId('stop-map')).toBeNull();
    expect(mapNow().free).toBeFalsy();
    expect(openMap()).toHaveProp('accessibilityLabel', 'Map. Stop 1 of 3: Amber Fort. Stop 3 of 3: Hawa Mahal visit');
    // The credit the licences ask for, in sight.
    expect(screen.getByText('© OpenMapTiles.org © OpenStreetMap')).toBeVisible();
  });

  it('shows the card of a tapped pin, moves the ring and the map to it, and ticks once', async () => {
    await showMap();
    const { view } = mapNow();
    // The fort is in the middle of the open part of the map.
    expect(onScreen(FORT, view, MAP_SIZE.width, MAP_SIZE.height)).toEqual({ x: expect.closeTo(185, 1), y: expect.closeTo(74, 1) });
    await tapAt(onScreen(PALACE, view, MAP_SIZE.width, MAP_SIZE.height));
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('selection');
    expect(mapNow().at).toBe('day-2-1-2');
    expect(onScreen(PALACE, mapNow().view, MAP_SIZE.width, MAP_SIZE.height).x).toBeCloseTo(185, 1);
  });

  it('writes the numbers and the ring’s name itself, on their pins, once the map is drawn', async () => {
    mockTripMap = { ...mockNoMap, places: PLACES };
    await show();
    await layCards();
    const words = () => screen.queryByTestId('pin-words', { includeHiddenElements: true });
    // Before the streets as after them: none of the map's own words is waited for.
    expect(within(words()!).getByText('Amber Fort', { includeHiddenElements: true })).toBeTruthy();
    await act(async () => mapNow().onDrawn!());
    expect(mapNow()).toMatchObject({ wordless: true });
    const spots = () => {
      const { stops, view } = mapNow();
      return stops.map((stop) => {
        const number = within(words()!).getByText(String(stop.number), { includeHiddenElements: true });
        const box = StyleSheet.flatten(number.parent!.props.style) as { height: number; left: number; top: number; width: number };
        const at = onScreen(stop, view, MAP_SIZE.width, MAP_SIZE.height);
        expect({ x: box.left + box.width / 2, y: box.top + box.height / 2 }).toEqual({ x: expect.closeTo(at.x, 3), y: expect.closeTo(at.y, 3) });
        return stop.key;
      });
    };
    expect(spots()).toContain('day-2-1-0');
    expect(within(words()!).getByText('Amber Fort', { includeHiddenElements: true })).toBeTruthy();
    await tapAt(onScreen(PALACE, mapNow().view, MAP_SIZE.width, MAP_SIZE.height));
    expect(spots()).toContain('day-2-1-2');
    expect(within(words()!).getByText('Hawa Mahal', { includeHiddenElements: true })).toBeTruthy();
  });

  it('turns the cards or scrolls the page under a drag that starts on the map, and opens only for a tap', async () => {
    await showMap();
    const screens = () => layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: 1, width: 402 }])[0]!;
    // Where a finger really lands: in the middle of the open map.
    const under = () => {
      const root = screens();
      const button = all(root).find(({ drawn }) => drawn.props.testID === 'open-map')!;
      const at = [button.box[0] + 60, button.box[1] + 30] as const;
      return { at, taken: taker(root, at)! };
    };
    const opened = () => screen.queryByRole('button', { name: 'Close' }) !== null;
    for (const [dx, dy] of [[-120, 4], [120, -3], [3, -140], [-2, 140]] as const) {
      const { at, taken } = under();
      expect(taken.drawn.props.testID).toBe('open-map');
      // It is one of the sideways list's own, so the list takes the finger once it moves, as it does on a card.
      let above = taken.parent;
      while (above && above.drawn.props.testID !== 'pager') above = above.parent;
      expect(above).not.toBeNull();
      await act(async () => finger(taken, [at, [at[0] + dx / 2, at[1] + dy / 2], [at[0] + dx, at[1] + dy]], { slides: true }));
      expect(opened()).toBe(false);
    }
    const { at, taken } = under();
    await act(async () => finger(taken, [at, [at[0] + 2, at[1] + 1]]));
    expect(opened()).toBe(true);
  });

  it('draws the large map from the network while there is one, and else from what the phone holds, no further than that goes', async () => {
    const kept: SavedMap = { tiles: 't' };
    mockKept.mockReturnValue(kept);
    const large = async (online: boolean) => {
      mockTripMap = { ...mockNoMap, from: kept, online, places: PLACES };
      const { unmount } = await show();
      await layCards();
      await act(async () => mapNow().onDrawn!());
      await tapAt({ x: 4, y: 4 });
      const [whole, words] = [screen.getByTestId('large-map'), screen.getByTestId('large-map-words')];
      await fireEvent(whole, 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
      await fireEvent(words, 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
      const told = mapNow();
      // Its ground, until there is a picture.
      const cover = () => screen.queryByTestId('large-map-cover', { includeHiddenElements: true });
      expect(cover()?.props.pointerEvents).toBe('none');
      await act(async () => told.onFirst!());
      expect(cover()).toBeNull();
      await unmount();
      return told;
    };
    const near = await large(true);
    expect(near).toMatchObject({ free: true, from: null });
    expect(near.bounds).toBeUndefined();
    const far = await large(false);
    expect(far).toMatchObject({ deepest: expect.any(Number), free: true, from: kept });
    const [west, south, east, north] = far.bounds!;
    expect(west < far.view.lng && far.view.lng < east && south < far.view.lat && far.view.lat < north).toBe(true);
  });

  it.each([1, 1.3, 3.1])('keeps the credit under the cards and every pin and name above them, with text at %sx', async (fontScale) => {
    await atPhone({ fontScale });
    // A third stop just south of the fort: its pin would lie under the card.
    mockTripMap = { ...mockNoMap, places: { ...PLACES, 'day-2-1-1': { lat: 26.9, lng: 75.8507, name: 'Lunch place' } } };
    await show();
    await layCards();
    await act(async () => mapNow().onDrawn!());
    const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale, width: 402 }]);
    const box = (id: string) => all(root!).find(({ drawn }) => drawn.props.testID === id)!.box;
    const [credit, card, map] = [box('map-credit'), box('pager-card'), box('stop-map')];
    expect(credit[1]).toBeGreaterThanOrEqual(card[1] + card[3]);
    const { stops, view } = mapNow();
    const open = card[1] - map[1];
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) {
      const { y } = onScreen(stop, view, map[2], mapHeight());
      expect(y).toBeGreaterThanOrEqual(13);
      // 13 to a pin's edge, 18 to the ring's; a name of two lines ends 47 under a pin that is not alone in its row.
      expect(y + (stop.key === mapNow().at ? 18 : 13)).toBeLessThanOrEqual(open);
      if (fontScale < 2 && stop.name) expect(y + 47).toBeLessThanOrEqual(open);
    }
  });

  it('has plain ground above a stop that has no place, never the streets of another, and the page stays still', async () => {
    await showMap();
    const { view } = mapNow();
    const room = () => screen.getAllByTestId('open-map', { includeHiddenElements: true }).map(({ props }) => (StyleSheet.flatten(props.style) as { height: number }).height);
    const before = room();
    const ground = () => screen.queryByTestId('map-ground', { includeHiddenElements: true });
    expect(ground()).toBeNull();
    await fireEvent.press(within(screen.getByTestId('list')).getByRole('button', { name: /Lunch at the hotel/ }));
    expect(mapNow().at).toBeNull();
    expect(mapNow().view).toEqual(view);
    expect(StyleSheet.flatten(ground()!.props.style)).toMatchObject({ backgroundColor: customerTheme.color.mapGround, bottom: 0, left: 0, right: 0, top: 0 });
    expect(screen.queryByTestId('pin-words', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Map\. / })).toBeNull();
    expect(room()).toEqual(before);
    expect(panel()?.backgroundColor).toBe(customerTheme.color.mapGround);
  });

  it('opens the map large from anywhere else on it, with a way back and one to the maps app', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await showMap();
    await tapAt({ x: 4, y: 4 });
    expect(mockScrollToOffset).not.toHaveBeenCalled();
    const first = screen.getByRole('button', { name: 'Stop 1 of 3: Amber Fort' });
    expect(first).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Stop 3 of 3: Hawa Mahal visit' }));
    expect(first).not.toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Open in Maps' }));
    expect(openURL).toHaveBeenCalledWith('https://maps.apple.com/?ll=26.92400,75.82670&q=Hawa%20Mahal');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('button', { name: 'Stop 1 of 3: Amber Fort' })).toBeNull();
  });

  it('stays on the stop the large map was left on', async () => {
    await showMap();
    await tapAt({ x: 4, y: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Stop 3 of 3: Hawa Mahal visit' }));
    expect(mockScrollToOffset).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    expect(mapNow().at).toBe('day-2-1-2');
  });

  it('makes way when a link opens another page behind the large map', async () => {
    mockTripMap = { ...mockNoMap, places: PLACES };
    const { rerender } = await show();
    await layCards();
    await act(async () => mapNow().onDrawn!());
    await tapAt({ x: 4, y: 4 });
    await rerender(page());
    expect(screen.getByRole('button', { name: 'Close' })).toBeOnTheScreen();
    mockPath = '/trip/trip-1/updates';
    try {
      await rerender(page());
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    } finally {
      mockPath = '/trip/trip-1/plan';
    }
  });

  it.each([
    [320, customerTheme],
    [320, themeForScript(customerTheme, 'indic')],
    [360, themeForScript(customerTheme, 'indic')],
    [402, themeForScript(customerTheme, 'indic')],
  ])('has the whole credit on one line, %s wide, whatever the language and text size', async (width, theme) => {
    look = theme;
    try {
      for (const fontScale of [1, 3.1]) {
        await atPhone({ fontScale, width });
        mockTripMap = { ...mockNoMap, places: PLACES };
        const { unmount } = await show();
        await layCards();
        await act(async () => mapNow().onDrawn!());
        const credit = screen.getByText(MAP_CREDIT);
        // It is a licence's condition: it does not grow, for grown it would be cut.
        expect(credit).toHaveProp('allowFontScaling', false);
        const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: 1, width }]);
        const holder = all(root!).find(({ drawn }) => drawn.props.testID === 'map-credit')!;
        const words = holder.children[0]!;
        expect(words.box[2]).toBeGreaterThan(150);
        expect(words.box[2]).toBeLessThan(holder.box[2] - 2 * space.lg);
        await unmount();
      }
    } finally {
      look = customerTheme;
    }
  });

  /** No panel, no credit, no button: nothing says there could be a map. */
  const cardsAlone = () => {
    expect(screen.queryByText(/OpenStreetMap/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Map\. / })).toBeNull();
    for (const button of screen.queryAllByTestId('open-map', { includeHiddenElements: true })) expect(button).toBeDisabled();
    expect(panel()?.backgroundColor).toBeUndefined();
    expect(within(screen.getByTestId('pager')).getByText('Amber Fort')).toBeOnTheScreen();
  };

  it('keeps its one map from day to day, under plain ground on a day with no pins, until the page is left', async () => {
    mockTripMap = { ...mockNoMap, places: PLACES };
    const { unmount } = await show();
    await layCards();
    await act(async () => mapNow().onDrawn!());
    const { from, view } = mapNow();
    const ground = () => screen.queryByTestId('map-ground', { includeHiddenElements: true });
    const row = (name: RegExp) => within(screen.getByTestId('list')).getAllByRole('button', { name })[0]!;
    for (let turn = 0; turn < 3; turn += 1) {
      expect(ground()).toBeNull();
      // The third day has no place at all.
      await fireEvent.press(row(/Check-in at Hotel Clarks Amer$/));
      expect(ground()).not.toBeNull();
      expect(mapNow()).toMatchObject({ at: null, from, stops: [], view });
      await fireEvent.press(row(/Amber Fort/));
      expect(mapNow().at).toBe('day-2-1-0');
    }
    expect(mockLives.mock.calls).toEqual([['made']]);
    await unmount();
    expect(mockLives.mock.calls).toEqual([['made'], ['gone']]);
  });

  it('shows the whole trip above a stop with no place, every town and none chosen, and nothing moves', async () => {
    const UDAIPUR = { lat: 24.5833, lng: 73.6833, name: 'Udaipur' };
    mockTripMap = { ...mockNoMap, places: { 'day-1-0-0': JAIPUR, 'day-3-2-0': UDAIPUR }, whole: [JAIPUR, UDAIPUR] };
    await show();
    await layCards();
    // No ring, no number, no place claimed; the map is as wide as the trip.
    expect(mapNow()).toMatchObject({ at: null, stops: [{ name: 'Jaipur', number: 0 }, { name: 'Udaipur', number: 0 }] });
    expect(mapNow().view.zoom).toBeLessThan(9);
    expect(screen.queryByTestId('pin-ring', { includeHiddenElements: true })).toBeNull();
    // Read as the trip's map, and no button: there is no stop to open it on.
    expect(screen.getByLabelText('Map. Jaipur. Udaipur')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Map\. / })).toBeNull();
    expect(screen.getAllByTestId('open-map', { includeHiddenElements: true })[0]!.props.style).toMatchObject({ height: 148 + space.sm });
  });

  it('has the map’s ground behind the words on its copy, fading out below them, where no pin stands', async () => {
    const piece = { bytes: null, save: jest.fn(), state: 'saved' } as const;
    mockTripMap = { ...mockNoMap, from: { tiles: 't' }, piece, places: { 'day-2-1-0': FORT } };
    const { rerender } = await show();
    await layCards();
    const lay = (height: number) => fireEvent(screen.getByTestId('map-piece'), 'layout', { nativeEvent: { layout: { height, width: 150, x: 0, y: 0 } } });
    const band = () => screen.queryByTestId('piece-band', { includeHiddenElements: true });
    await lay(24);
    const words = space.xs + 24;
    expect(band()!.props.pointerEvents).toBe('none');
    const { backgroundImage, height } = StyleSheet.flatten(band()!.props.style) as unknown as { backgroundImage: { colorStops: { color: string; positions: string[] }[] }[]; height: number };
    expect(height).toBe(words + 16);
    const [, solid, clear] = backgroundImage[0]!.colorStops;
    expect((parseFloat(solid!.positions[0]!) / 100) * height).toBeCloseTo(words, 2);
    expect(clear!.color).toBe(`${customerTheme.color.mapGround}00`);
    // The pin stands at 74.
    await lay(60);
    expect(band()).toBeNull();
    // A button hides nothing that it does not cover.
    await lay(24);
    mockTripMap = { ...mockTripMap, piece: { ...piece, state: 'ready' } };
    await rerender(page());
    expect(band()).toBeNull();
  });

  it('has that band above a whole trip too, whose towns stand lower', async () => {
    const towns = [{ lat: 34.05, lng: 74.38, name: 'Gulmarg' }, { lat: 34.084, lng: 74.797, name: 'Srinagar' }, { lat: 34.01, lng: 75.31, name: 'Pahalgam' }];
    mockTripMap = { ...mockNoMap, from: { tiles: 't' }, online: false, piece: { bytes: null, save: jest.fn(), state: 'saved' }, places: { 'day-1-0-0': towns[0]! }, whole: towns };
    await show();
    await layCards();
    await fireEvent(screen.getByTestId('map-piece'), 'layout', { nativeEvent: { layout: { height: 24, width: 150, x: 0, y: 0 } } });
    expect(mapNow().at).toBeNull();
    expect(screen.queryByTestId('piece-band', { includeHiddenElements: true })).not.toBeNull();
  });

  describe('a small map that is blank for want of internet', () => {
    const NEEDS = 'The map needs internet';
    const says = () => screen.queryAllByText(NEEDS).length;
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const told = () => say.mock.calls.filter(([words]) => words === NEEDS).length;
    const offline: Partial<TripMap> = { check: true, online: false, places: PLACES, ready: true };
    const open = async (map: Partial<TripMap>) => {
      mockTripMap = { ...mockNoMap, ...map };
      const { rerender } = await show();
      await layCards();
      return async (next: Partial<TripMap>) => {
        mockTripMap = { ...mockTripMap, ...next };
        await rerender(page());
      };
    };
    const blank = (is: boolean) => act(async () => mapNow().onBlank!(is));

    it('says so where the button to save it was, until something is drawn, and aloud once, not on every card', async () => {
      const now = await open({ piece: { bytes: 12_400_000, save: jest.fn(), state: 'ready' }, places: PLACES });
      await act(async () => mapNow().onDrawn!());
      expect(screen.getByRole('button', { name: /^Save map/ })).toBeOnTheScreen();
      await now(offline);
      expect(says()).toBe(0);
      await blank(true);
      expect(says()).toBe(1);
      expect(screen.queryByRole('button', { name: /^Save map/ })).toBeNull();
      expect(told()).toBe(1);
      // The next card has a map of its own to look at.
      await tapAt(onScreen(PALACE, mapNow().view, MAP_SIZE.width, MAP_SIZE.height));
      expect(mapNow().at).toBe('day-2-1-2');
      expect(says()).toBe(0);
      await blank(true);
      expect(says()).toBe(1);
      await blank(false);
      expect(says()).toBe(0);
      expect(told()).toBe(1);
    });

    it('says so on a line that does not answer, and nothing beside a map that works without', async () => {
      const now = await open({ piece: { bytes: 1, save: jest.fn(), state: 'ready' }, places: PLACES });
      await blank(true);
      expect(says()).toBe(1);
      expect(mapNow().bare).toBe(true);
      // The copy has come to the phone: the page takes it, and only then are its words true.
      const piece = { bytes: null, save: jest.fn(), state: 'saved' } as const;
      const takeCopy = jest.fn();
      await now({ piece, takeCopy });
      expect(takeCopy).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Works without internet')).toBeNull();
      await now({ from: { tiles: 't' }, piece });
      expect(mapNow().onBlank).toBeUndefined();
      expect(says()).toBe(0);
      expect(screen.getByText('Works without internet')).toBeOnTheScreen();
      expect(takeCopy).toHaveBeenCalledTimes(1);
    });

    it('asks again as the line comes back, once each time, and shows what then comes', async () => {
      const now = await open(offline);
      await act(async () => mapNow().onDrawn!());
      await blank(true);
      expect(mapNow().turn).toBe(0);
      for (const turn of [1, 2]) {
        await now({ check: false, online: true });
        expect(mapNow().turn).toBe(turn);
        await blank(true);
        expect(mapNow().turn).toBe(turn);
        await now({ check: true, online: false });
        await blank(true);
      }
      await now({ check: false, online: true });
      await blank(false);
      expect(says()).toBe(0);
      expect(screen.queryByTestId('map-ground', { includeHiddenElements: true })).toBeNull();
    });
  });

  it('draws the whole trip from the phone’s own copy with no line, and no town under the words on it', async () => {
    const UDAIPUR = { lat: 24.5833, lng: 73.6833, name: 'Udaipur' };
    const from = { tiles: 't' };
    mockTripMap = { ...mockNoMap, from, online: false, piece: { bytes: null, save: jest.fn(), state: 'saved' }, places: { 'day-1-0-0': JAIPUR, 'day-3-2-0': UDAIPUR }, whole: [JAIPUR, UDAIPUR] };
    await show();
    await layCards();
    expect(mapNow()).toMatchObject({ at: null, from });
    expect(mapNow().stops.map(({ name }) => name)).toEqual(['Jaipur', 'Udaipur']);
    // Jaipur lies to the north, here as far as the words are made to reach.
    const spot = onScreen(JAIPUR, mapNow().view, MAP_SIZE.width, mapHeight());
    await fireEvent(screen.getByTestId('map-piece'), 'layout', { nativeEvent: { layout: { height: spot.y, width: spot.x, x: 0, y: 0 } } });
    expect(mapNow().stops.map(({ name }) => name)).toEqual(['Udaipur']);
  });

  describe('the page', () => {
    const kept: SavedMap = { tiles: 't' };
    const inTree = (id: string) => screen.queryByTestId(id, { includeHiddenElements: true });
    /** Where the panel, its cards, its clear buttons and what is under it are. */
    const places = () => {
      const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: 1, width: 402 }]);
      const of = (id: string) => all(root!).find(({ drawn }) => drawn.props.testID === id)?.box ?? null;
      return { cards: of('pager-card'), list: of('list'), panel: of('map-panel'), room: of('open-map') };
    };
    /** What Android shows as black can never be seen: the map ends with the panel, and is under a sheet of plain ground. */
    const covered = () => {
      const box = inTree('map-box')!;
      expect(StyleSheet.flatten(box.props.style)).toMatchObject({ bottom: 0, left: 0, overflow: 'hidden', position: 'absolute', right: 0, top: 0 });
      expect(box.props.pointerEvents).toBe('none');
      const last = (box.children as Instance[]).at(-1)!;
      expect(last.props.testID).toBe('map-ground');
      expect(StyleSheet.flatten(last.props.style)).toMatchObject({ backgroundColor: look.color.mapGround, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 });
    };
    /** With no streets the room still says something: its pins, numbered and named, where they are. */
    const pinsAlone = () => {
      covered();
      expect(screen.getAllByTestId('pin-dot', { includeHiddenElements: true }).length).toBeGreaterThan(0);
      expect(inTree('pin-ring')).not.toBeNull();
      expect(within(inTree('pin-words')!).getByText('Amber Fort', { includeHiddenElements: true })).toBeTruthy();
      expect(openMap()).toBeOnTheScreen();
      expect(inTree('map-credit')).toBeNull();
    };
    const streets = () => {
      expect(inTree('map-ground')).toBeNull();
      expect(inTree('map-credit')).not.toBeNull();
    };
    const open = async (map: Partial<TripMap>) => {
      mockTripMap = { ...mockNoMap, places: PLACES, ...map };
      const { rerender } = await show();
      const first = places();
      await layCards();
      return {
        first,
        now: async (next: Partial<TripMap> = {}) => {
          mockTripMap = { ...mockTripMap, ...next };
          await rerender(page());
        },
      };
    };
    const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      look = customerTheme;
      jest.useRealTimers();
    });

    describe.each([
      ['by day', customerTheme, customerDarkTheme],
      ['by night', customerDarkTheme, customerTheme],
    ])('%s', (_, scheme, other) => {
      beforeEach(() => {
        look = scheme;
      });

      it('has its cards in one place from the first frame on, the first opening and every later one', async () => {
        for (let opening = 0; opening < 3; opening += 1) {
          mockStarts.length = 0;
          mockTripMap = { ...mockNoMap, from: opening ? kept : null, places: PLACES };
          const { unmount } = await show();
          const first = places();
          expect(first.cards![1] - first.panel![1]).toBe(148 + space.sm);
          for (const [height, step] of [[120, () => {}], [CARDS.height, () => pass(500)], [CARDS.height, () => act(async () => mapNow().onDrawn!())], [CARDS.height, () => pass(2000)]] as const) {
            await layCards(height);
            await step();
            expect(places()).toEqual(first);
          }
          // Level with the page, inside the panel: never at its edge.
          expect(new Set(mockStarts)).toEqual(new Set([customerTheme.frame]));
          await unmount();
        }
      });

      it('has its room from the first frame, and stays where it is through all that a map can do', async () => {
        const { first, now } = await open({});
        const still = () => expect(places()).toEqual(first);
        expect(first.room![3]).toBe(148 + space.sm);
        still();
        pinsAlone();
        // Late, and later.
        await pass(7000);
        still();
        await pass(60_000);
        still();
        pinsAlone();
        await act(async () => mapNow().onDrawn!());
        still();
        streets();
        // The clock, each minute; and the line goes and comes back.
        for (let minute = 0; minute < 2; minute += 1) {
          const { from, stops, view } = mapNow();
          mockTrip = { ...mockTrip, data: { ...DETAIL } };
          await now();
          await pass(60_000);
          still();
          streets();
          // The very same map: nothing is moved, drawn or made anew.
          expect(mapNow().view).toBe(view);
          expect(mapNow().stops).toBe(stops);
          expect(mapNow().from).toBe(from);
        }
        await now({ check: true, online: false, ready: false });
        still();
        streets();
        await act(async () => mapNow().onBlank!(true));
        still();
        pinsAlone();
        await act(async () => mapNow().onBlank!(false));
        still();
        streets();
        await now({ check: false, online: true, ready: true });
        still();
        // A new theme is a new map, and has drawn nothing yet.
        look = other;
        await now();
        await act(async () => mapNow().onLost!());
        still();
        pinsAlone();
        await pass(60_000);
        still();
        await act(async () => mapNow().onDrawn!());
        still();
        streets();
      });

      it.each([
        ['the tiles are down', {}],
        ['the copy on the phone does not draw', { from: kept, online: false }],
      ])('keeps its room and its pins when the streets never come: %s', async (_state, map) => {
        const { first } = await open(map);
        await pass(600_000);
        expect(places()).toEqual(first);
        pinsAlone();
      });

      it.each([
        ['there is no line and nothing kept', { check: true, online: false, ready: false }],
        ['no stop has a place', { places: {} }],
      ])('has the cards alone for the whole visit when %s', async (_state, map) => {
        const { first, now } = await open(map);
        expect(first.panel![3]).toBe(first.cards![3]);
        const alone = () => {
          expect(places()).toEqual(first);
          expect(inTree('map-box')).toBeNull();
          cardsAlone();
        };
        alone();
        await pass(60_000);
        alone();
        // The line comes, the places are found, a copy is saved: the panel is in sight, and stays as it is.
        await now({ check: false, from: kept, online: true, places: PLACES, ready: true });
        await pass(60_000);
        alone();
      });
    });

    it.each([
      ['the map', { places: PLACES }],
      ['the cards alone', { places: {} }],
    ])('never moves the list under the finger as the day of its cards changes, with %s', async (_state, map) => {
      // One day's card is taller than the others: two lines of name, and a note.
      const long = 'Day 3 (2026-12-08): 19:00 Welcome dinner with all the dealers of the northern region on the terrace of the old palace (smart casual, coaches leave the hotel lobby at half past six, bring a shawl)';
      mockTrip = { ...mockTrip, data: { ...DETAIL, plan: { ...DETAIL.plan!, content: [...PLAN.split('\n').slice(0, 2), long].join('\n') } } };
      await open(map);
      const picture = () => screen.toJSON() as unknown as Drawn;
      // All at once: each call lays out in a process of its own.
      const heights = (pictures: Drawn[]) =>
        layOut(pictures.map((drawn) => ({ drawn, fontScale: 1, width: 402 }))).map((root) => {
          const of = (id: string) => all(root).filter(({ drawn }) => drawn.props.testID === id);
          return { cards: of('pager-card').map(({ box }) => box[3]), list: of('list')[0]!.box, tallest: of('pager-tallest')[0]?.box[3] };
        });
      // Told before the first picture, on a phone.
      const [first] = heights([picture()]);
      expect(first!.tallest).toBeGreaterThan(Math.max(...first!.cards));
      await fireEvent(inTree('pager-tallest')!, 'layout', { nativeEvent: { layout: { height: first!.tallest, width: 1, x: 0, y: 0 } } });
      expect(inTree('pager-tallest')).toBeNull();
      const top = (day: number) => {
        const index = mockList.data.findIndex((row) => row.kind !== 'text' && row.day === day);
        return act(async () => mockList.onViewableItemsChanged({ viewableItems: [{ index, isViewable: true, item: mockList.data[index] }] }));
      };
      const [still, empty, filled] = [[picture()], [] as Drawn[], [] as Drawn[]];
      try {
        mockNewListEmpty = true;
        for (const day of [2, 0, 1, 2, 1, 0]) {
          await top(day);
          empty.push(picture());
          await act(async () => mockFill());
          filled.push(picture());
        }
      } finally {
        mockNewListEmpty = false;
      }
      const [at, ...after] = heights([...still, ...empty, ...filled]);
      // Also while the new day's list is empty there are cards: the last day's.
      for (const { cards } of after) expect(cards.length).toBeGreaterThan(0);
      for (const { list } of after) expect(list).toEqual(at!.list);
    });

    describe('as the day changes', () => {
      const day = (index: number) => {
        const row = mockList.data.findIndex((item) => item.kind !== 'text' && item.day === index);
        return act(async () => mockList.onViewableItemsChanged({ viewableItems: [{ index: row, isViewable: true, item: mockList.data[row] }] }));
      };
      /** The cards in sight: by the name of a stop of each day. */
      const inSight = () => {
        const seen = (node: Instance | null): boolean => !node || (StyleSheet.flatten(node.props.style)?.opacity !== 0 && seen(node.parent));
        const pagers = screen.getAllByTestId('pager', { includeHiddenElements: true }).filter(seen);
        return ['Arrival in Jaipur', 'Amber Fort', 'Check-in at Hotel Clarks Amer'].filter((name) => pagers.some((pager) => within(pager).queryByText(name, { includeHiddenElements: true })));
      };
      const reanimated = jest.requireMock('react-native-reanimated') as { useReducedMotion: () => boolean };
      const moves = reanimated.useReducedMotion;
      afterEach(() => {
        mockNewListEmpty = false;
        reanimated.useReducedMotion = moves;
      });

      it.each([
        ['by a fade', false],
        ['at once with reduced motion', true],
      ])('keeps the old cards until the new ones are drawn, and then changes over %s', async (_how, reduced) => {
        reanimated.useReducedMotion = () => reduced;
        await open({});
        expect(inSight()).toEqual(['Amber Fort']);
        mockNewListEmpty = true;
        await day(2);
        await pass(800);
        expect(inSight()).toEqual(['Amber Fort']);
        // They cannot be turned any more, nor read out as if they were of the new day.
        const leaving = inTree('cards-leaving')!;
        expect(leaving.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' });
        expect(leaving.props.exiting !== undefined).toBe(!reduced);
        const { transitionDuration, transitionProperty } = StyleSheet.flatten(inTree('cards-coming')!.props.style) as Record<string, unknown>;
        expect({ transitionDuration, transitionProperty }).toEqual(reduced ? {} : { transitionDuration: 150, transitionProperty: 'opacity' });
        await act(async () => mockFill());
        expect(inSight()).toEqual(['Check-in at Hotel Clarks Amer']);
        expect(inTree('cards-leaving')).toBeNull();
        expect(inTree('cards')!.props.pointerEvents).toBe('auto');
      });

      it('waits only for the last of several days, and for a new list of a day come back to', async () => {
        await open({});
        mockNewListEmpty = true;
        await day(2);
        await day(0);
        expect(inSight()).toEqual(['Amber Fort']);
        await day(1);
        expect(inSight()).toEqual(['Amber Fort']);
        expect(inTree('cards-coming')).not.toBeNull();
        await day(0);
        await act(async () => mockFill());
        expect(inSight()).toEqual(['Arrival in Jaipur']);
        expect(screen.getAllByTestId('pager', { includeHiddenElements: true })).toHaveLength(1);
      });
    });

    it.each([
      ['below the screen', 874 + 200, true],
      ['just below its edge, where a flung page would show it', 874 + 40, false],
      ['in sight', 500, false],
      ['above the screen, over what is being read', -400, false],
    ])('takes its room after the first look for places only out of sight: %s', async (_state, top, takes) => {
      nativeMethods.measureInWindow.mockImplementation((told: (...sides: number[]) => void) => told(0, top, 370, 168));
      try {
        const { first, now } = await open({ places: {} });
        expect(first.panel![3]).toBe(first.cards![3]);
        await now({ places: PLACES });
        await layCards();
        await pass(1000);
        if (takes) pinsAlone();
        else expect(places()).toEqual(first);
      } finally {
        nativeMethods.measureInWindow.mockReset();
      }
    });
  });

  it('turns the large map to the phone’s own copy when the wifi has nothing behind it', async () => {
    jest.useFakeTimers();
    const kept: SavedMap = { tiles: 't' };
    mockKept.mockReturnValue(kept);
    const large = async () => {
      mockTripMap = { ...mockNoMap, from: kept, places: PLACES };
      const { unmount } = await show();
      await layCards();
      await tapAt({ x: 4, y: 4 });
      await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
      await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
      expect(mapNow()).toMatchObject({ free: true, from: null });
      return unmount;
    };
    const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
    try {
      const close = await large();
      await pass(4900);
      expect(mapNow().from).toBeNull();
      await pass(200);
      expect(mapNow()).toMatchObject({ bounds: expect.any(Array), free: true, from: kept });
      await close();
      // Drawn from the network in time, it stays there; a stop it has nothing for turns it as well.
      await large();
      await act(async () => mapNow().onDrawn!());
      await pass(20_000);
      expect(mapNow().from).toBeNull();
      await act(async () => mapNow().onBlank!(true));
      expect(mapNow().from).toEqual(kept);
    } finally {
      mockKept.mockReturnValue(null);
      jest.useRealTimers();
    }
  });

  it('goes back to the network when it answers after all, and not to and fro', async () => {
    jest.useFakeTimers();
    const kept: SavedMap = { tiles: 't' };
    mockKept.mockReturnValue(kept);
    const pass = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
    const before = globalThis.fetch;
    const ask = jest.fn(async (): Promise<Partial<Response>> => {
      throw new TypeError('Network request failed');
    });
    globalThis.fetch = ask as unknown as typeof fetch;
    try {
      mockTripMap = { ...mockNoMap, from: kept, places: PLACES };
      await show();
      await layCards();
      await tapAt({ x: 4, y: 4 });
      await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
      await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
      await pass(5100);
      expect(mapNow().from).toEqual(kept);
      await pass(20_000);
      expect(ask).toHaveBeenCalled();
      expect(mapNow().from).toEqual(kept);
      ask.mockImplementation(async () => ({ ok: true }));
      await pass(10_000);
      expect(mapNow()).toMatchObject({ free: true, from: null });
      // However slowly it draws now.
      await pass(60_000);
      expect(mapNow().from).toBeNull();
      for (let turn = 0; turn < 2; turn += 1) {
        await act(async () => mapNow().onBlank!(true));
        expect(mapNow().from).toEqual(kept);
        await pass(20_000);
      }
      expect(mapNow().from).toEqual(kept);
    } finally {
      globalThis.fetch = before;
      mockKept.mockReturnValue(null);
      jest.useRealTimers();
    }
  });

  it("brings a stop tapped in the list to the pager, swapping in that stop's day", async () => {
    await show();
    await fireEvent.press(within(screen.getByTestId('list')).getByRole('button', { name: /Check-in at Hotel Clarks Amer$/ }));
    const pager = within(screen.getByTestId('pager'));
    expect(pager.getByText('Check-in at Hotel Clarks Amer')).toBeOnTheScreen();
    expect(pager.queryByText('Amber Fort')).toBeNull();
  });

  it('shows a card tapped in the pager in the list, and the next stop from the bar in both', async () => {
    await show();
    await fireEvent.press(within(screen.getByTestId('pager')).getByRole('button', { name: /Hawa Mahal visit/ }));
    expect(mockScrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: expect.any(Number) }));
    const row = mockScrollToIndex.mock.calls[0][0].index;
    mockScrollToIndex.mockClear();
    mockScrollToOffset.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' }));
    expect(mockScrollToIndex.mock.calls[0][0].index).toBe(row - 1);
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
  });

  it.each([1, 1.3, 2])('keeps a place longer than its map card whole, with text at %sx on a narrow phone', async (fontScale) => {
    await atPhone({ fontScale, height: 800, width: 360 });
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, content: PLAN.replace('Lunch at the hotel', 'Thiruvananthapuram temple') } }, savedAt: null, status: 'live' };
    await show();
    const { maxFontSizeMultiplier, style } = within(screen.getByTestId('pager')).getByText('Thiruvananthapuram temple').props;
    const { fontSize } = StyleSheet.flatten(style);
    // 8.668 ems as a browser draws it, in the 237 points a card has at the usual size, 245 in the low one.
    expect(8.668 * fontSize * Math.min(fontScale, maxFontSizeMultiplier)).toBeLessThanOrEqual(fontScale === 2 ? 245 : 237);
    expect(fontSize).toBeGreaterThanOrEqual(0.8 * customerTheme.type.section.fontSize);
  });

  it('at the largest text, gives the map card only the place and its time, clear of each other', async () => {
    await atPhone({ fontScale: 3.1 });
    await show();
    const pager = within(screen.getByTestId('pager'));
    const name = pager.getByText('Lunch at the hotel');
    expect(name.props).toMatchObject({ maxFontSizeMultiplier: 1, numberOfLines: 3 });
    // Kept to its box: a title is otherwise drawn unclipped, its next line over the day under it.
    expect(StyleSheet.flatten(name.props.style).overflow).toBe('hidden');
    expect(pager.getByText('13:00')).toBeOnTheScreen();
    expect(pager.queryByText('Up next')).toBeNull();
    // The bar says when the next stop is, whole, and a screen reader hears where too.
    const next = screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' });
    expect(within(next).getByText('13:00')).toBeOnTheScreen();
    expect(within(next).queryByText(/Lunch/)).toBeNull();
  });

  it.each([
    ['an iPhone at its largest text', { fontScale: 3.1, height: 874, width: 402 }, 106],
    ['a small iPhone at its largest text', { fontScale: 3.1, height: 812, width: 375 }, 94],
    ['an Android phone at its largest text', { fontScale: 2, height: 800, width: 360 }, 96],
    ['a short Android phone at its largest text', { fontScale: 2, height: 640, width: 360 }, 96],
  ])('leaves the list at least half the screen on %s', async (_name, phone, header) => {
    await atPhone(phone);
    // A name of three lines on the card, the most it takes.
    const long = PLAN.replace('Lunch at the hotel', 'Pahalgam through the saffron fields of Pampore and Avantipora on the way');
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, content: long } }, savedAt: null, status: 'live' };
    mockTripMap = { ...mockNoMap, places: { 'day-2-1-0': FORT } };
    await show();
    // A short phone at this size has no room for the map or its cards.
    if (screen.queryByTestId('pager')) {
      const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: phone.fontScale, width: phone.width }]);
      const cards = all(root!).filter(({ drawn }) => ['pager-card', 'pager-tallest'].includes(String(drawn.props.testID)));
      await layCards(Math.max(...cards.map(({ box }) => box[3])));
    }
    // The bar over the list, with the day, the next stop and the map.
    const over = (node: Drawn): Drawn | undefined => {
      const drawn = (node.children ?? []).filter((child): child is Drawn => typeof child !== 'string');
      return drawn.some((child) => child.props.testID === 'list') ? drawn[0] : drawn.map(over).find(Boolean);
    };
    const [bar] = layOut([{ drawn: over(screen.toJSON() as unknown as Drawn)!, fontScale: phone.fontScale, width: phone.width }]);
    expect(phone.height - header - bar!.box[3]).toBeGreaterThanOrEqual(phone.height / 2);
  });

  describe('the words on the map’s copy', () => {
    const PIECES = [
      { bytes: null, state: 'none' },
      { bytes: 6_640_000, state: 'ready' },
      { bytes: 6_640_000, state: 'saving' },
      { bytes: 6_640_000, state: 'failed' },
      { bytes: 6_640_000, state: 'saved' },
      { bytes: 6_640_000, state: 'refused' },
    ] as const;
    const save = jest.fn();
    const told = () => ({ button: screen.queryByRole('button', { name: /^(Save map|Saving map|Map not saved)/ }), line: screen.queryByLabelText('The map works without internet') });

    it.each([
      [402, 1],
      [320, 1],
      [320, 1.3],
      [402, 3.1],
      [440, 2],
    ])('come and go with nothing on the page moved, clear of the page’s own pin and cards, %i wide at %sx', async (width, fontScale) => {
      await atPhone({ fontScale, height: 956, width });
      const pictures: Drawn[] = [];
      let tall = 0;
      for (const piece of PIECES) {
        mockTripMap = { ...mockNoMap, piece: { ...piece, save }, places: PLACES };
        const { unmount } = await show();
        await layCards();
        await act(async () => mapNow().onDrawn!());
        const words = screen.queryByTestId('map-piece');
        expect(words !== null).toBe(piece.state !== 'none');
        pictures.push(screen.toJSON() as unknown as Drawn);
        tall = mapHeight();
        await unmount();
      }
      const roots = layOut(pictures.map((drawn) => ({ drawn, fontScale, width })));
      const mine = (root: (typeof roots)[number]) => all(root).find(({ drawn }) => drawn.props.testID === 'map-piece');
      const others = roots.map((root) => {
        const words = mine(root);
        const own = new Set(words ? all(words) : []);
        return all(root).filter((view) => !own.has(view)).map(({ box, drawn }) => [drawn.type, drawn.props.testID, ...box]);
      });
      for (const other of others.slice(1)) expect(other).toEqual(others[0]);
      const { at, stops, view } = mapNow();
      for (const root of roots.slice(1)) {
        const { box, drawn } = mine(root)!;
        const map = all(root).find((one) => one.drawn.props.testID === 'stop-map')!.box;
        const card = all(root).find((one) => one.drawn.props.testID === 'pager-card')!.box;
        expect(box[0]).toBeGreaterThanOrEqual(map[0]);
        expect(box[0] + box[2]).toBeLessThanOrEqual(map[0] + map[2]);
        expect(box[1] + box[3]).toBeLessThanOrEqual(card[1]);
        // A thumb's size, for what takes one.
        if (drawn.props.pointerEvents !== 'none') expect(box[3]).toBeGreaterThanOrEqual(customerTheme.minTarget);
        const pin = onScreen(stops.find(({ key }) => key === at)!, view, map[2], tall);
        const beside = map[0] + pin.x - 20 >= box[0] + box[2];
        expect(beside || map[1] + pin.y - 20 >= box[1] + box[3]).toBe(true);
      }
    });

    it('offer the map with its size, say that it is coming, and then that it works, one at a time', async () => {
      const open = async (piece: (typeof PIECES)[number], online = true) => {
        mockTripMap = { ...mockNoMap, from: { tiles: 't' }, online, piece: { ...piece, save }, places: PLACES };
        await screen.rerender(page());
      };
      await showMap();
      expect(told()).toEqual({ button: null, line: null });
      await open(PIECES[1]);
      expect(told().line).toBeNull();
      expect(told().button).toHaveProp('accessibilityLabel', 'Save map, 6.6 MB');
      expect(screen.getByText('Save map · 6.6 MB')).toBeOnTheScreen();
      await fireEvent.press(told().button!);
      expect(save).toHaveBeenCalledTimes(1);
      // The map itself did not take the finger.
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
      await open(PIECES[2]);
      expect(told().button).toHaveProp('accessibilityLabel', 'Saving map…');
      expect(told().button).toBeDisabled();
      await open(PIECES[3]);
      await fireEvent.press(told().button!);
      expect(screen.getByText('Map not saved · Try again')).toBeOnTheScreen();
      expect(save).toHaveBeenCalledTimes(2);
      await open(PIECES[4]);
      expect(told().button).toBeNull();
      expect(told().line).toBeOnTheScreen();
      expect(screen.getByText('Works without internet')).toBeOnTheScreen();
      // With no line it still says so, and offers nothing that could only fail.
      await open(PIECES[4], false);
      expect(told().line).toBeOnTheScreen();
      for (const piece of [PIECES[1], PIECES[3]]) {
        await open(piece, false);
        expect(told()).toEqual({ button: null, line: null });
      }
    });

    it('have no pin under them, and leave every other where it is', async () => {
      // Lunch in the corner of the small map.
      const corner = { lat: 26.9859 + 0.02, lng: 75.8507 - 0.058, name: 'Lunch place' };
      mockTripMap = { ...mockNoMap, places: { ...PLACES, 'day-2-1-1': corner } };
      await show();
      await layCards();
      const keys = () => mapNow().stops.map(({ key }) => key);
      const spot = onScreen(corner, mapNow().view, MAP_SIZE.width, mapHeight());
      expect(keys()).toContain('day-2-1-1');
      const before = keys();
      mockTripMap = { ...mockTripMap, piece: { ...PIECES[1], save } };
      await screen.rerender(page());
      const lay = (width: number, height: number) => fireEvent(screen.getByTestId('map-piece'), 'layout', { nativeEvent: { layout: { height, width, x: 0, y: 0 } } });
      await lay(spot.x + 5, spot.y + 5);
      expect(keys()).toEqual(before.filter((key) => key !== 'day-2-1-1'));
      await lay(1, 1);
      expect(keys()).toEqual(before);
    });

    it('are not there where the page has no map', async () => {
      mockTripMap = { ...mockNoMap, piece: { ...PIECES[1], save } };
      await show();
      expect(told()).toEqual({ button: null, line: null });
    });
  });

  it('keeps the offline note in the bar', async () => {
    mockOffline = true;
    mockTrip = { data: DETAIL, savedAt: new Date(2026, 11, 7, 7, 12).getTime(), status: 'saved' };
    await show();
    expect(screen.getByText(/^Offline/)).toBeOnTheScreen();
  });

  it("draws a specimen trip's plan from its seed, whatever the server says", async () => {
    mockRouteId = 'seed-kashmir';
    mockTrip = { data: undefined, savedAt: null, status: 'loading' };
    await show();
    expect(screen.getAllByText(/Srinagar|Shikara|Gulmarg|Pahalgam|Dal Lake/).length).toBeGreaterThan(0);
  });

  it('keeps its placeholder while the trip is on the way', async () => {
    mockTrip = { data: undefined, savedAt: null, status: 'loading' };
    await show();
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  it('says so when nothing is saved for it offline', async () => {
    mockTrip = { data: undefined, savedAt: null, status: 'unavailable' };
    await show();
    expect(screen.queryByLabelText('Loading')).toBeNull();
    // On the first frame: the skeleton's 300 ms wait (R9) is for skeletons, never for an answer.
    expect(screen.getByText(/Connect to the internet/)).toBeVisible();
  });

  it('says so when the trip is no longer shared', async () => {
    mockTrip = { data: null, savedAt: null, status: 'live' };
    await show();
    expect(screen.getByText('Close')).toBeOnTheScreen();
  });
});
