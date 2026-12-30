import { customerTheme, ThemeProvider } from '@citius/ui';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, View } from 'react-native';

import { MapPager, type PagerMapStop } from '@/components/trip/map-pager';
import { type Tile, tilesOf, worldPoint } from '@/features/map/camera';
import type { TripMap } from '@/features/map/use-trip-map';

import { LargeMap, type LargeMapStop } from './large-map';
import type { StopMapProps } from './stop-map';

/** What is said over a map that has not got the ground of its place, small and large, whatever the line does; and how many maps are made. */

/** What the map has drawn, the calls it answers, and where it stands. */
let mockThings: () => object[] = () => [];
let mockNative: Record<string, (() => void) | undefined> = {};
let mockAt = { lat: 0, lng: 0, zoom: 0 };
let mockMade = 0;
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useEffect, useImperativeHandle } = jest.requireActual('react');
  const go = ({ center: [lng, lat], zoom }: any) => void (mockAt = { lat, lng, zoom });
  return {
    Camera: ({ initialViewState, ref }: any) => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      useEffect(() => go(initialViewState), []);
      useImperativeHandle(ref, () => ({ easeTo: go, flyTo: go, jumpTo: go }));
      return null;
    },
    GeoJSONSource: () => null,
    Layer: () => null,
    Map: ({ children, ref, ...props }: any) => {
      mockNative = props;
      useEffect(() => void (mockMade += 1), []);
      useImperativeHandle(ref, () => ({ queryRenderedFeatures: async () => mockThings() }));
      return children;
    },
    RasterDEMSource: () => null,
  };
});
jest.mock('./lazy-map', () => ({ LazyMap: (props: StopMapProps) => mockStopMap(props) }));
const mockStopMap = (props: StopMapProps) => {
  const StopMap = jest.requireActual('./stop-map').default;
  return <StopMap {...props} />;
};
jest.mock('@/features/map/letters', () => ({ useLetters: () => null }));
jest.mock('expo-router', () => ({ usePathname: () => '/trip/trip-1/plan' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 59 }) }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/lib/open-url', () => ({ openUrl: jest.fn() }));
jest.mock('@/components/journeys/animated-list', () => {
  const RN = jest.requireActual('react-native');
  return { AnimatedFlashList: ({ data, renderItem }: any) => <RN.View>{data.map((item: string, index: number) => <RN.View key={item}>{renderItem({ index, item })}</RN.View>)}</RN.View> };
});

/** A road of a square, as the map gives it back: its points on the square's own grid. `odd`: not on a coarser one too. */
const roadOf = ({ x, y, z }: Tile) => {
  const at = (part: number, side: number) => (side + part / 4096) / 2 ** z;
  const point = (right: number, down: number) => [at(right, x) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * at(down, y)))) * 180) / Math.PI];
  return { geometry: { coordinates: [point(101, 2001), point(1503, 2205), point(3999, 1777)], type: 'LineString' }, properties: {}, type: 'Feature' };
};
/** A sea that fills its square: four corners, a little over its edges. */
const seaOf = ({ x, y, z }: Tile) => {
  const at = (part: number, side: number) => (side + part / 4096) / 2 ** z;
  const point = (right: number, down: number) => [at(right, x) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * at(down, y)))) * 180) / Math.PI];
  return { geometry: { coordinates: [[point(-64, -64), point(4160, -64), point(4160, 4160), point(-64, 4160), point(-64, -64)]], type: 'Polygon' }, properties: {}, type: 'Feature' };
};
const depth = () => Math.min(14, Math.floor(mockAt.zoom));
const own = () => tilesOf(mockAt, 402, 874, depth());
const squareAt = (z: number): Tile => {
  const { x, y } = worldPoint(mockAt);
  return { x: Math.floor(x * 2 ** z), y: Math.floor(y * 2 ** z), z };
};
const nothing = () => [];
/** One road of a square of the whole district, stretched over the screen. */
const stray = () => [roadOf(squareAt(Math.max(0, depth() - 4)))];
/** A town seen before, shrunk to a patch. */
const patch = () => [roadOf(squareAt(depth() + 1)), roadOf(squareAt(depth() + 2))];
const ground = () => own().map(roadOf);

const TOKYO = { lat: 35.6812, lng: 139.7671, name: 'Tokyo' };
const NAHA = { lat: 26.2124, lng: 127.6809, name: 'Naha' };
const MAP: TripMap = { check: false, from: null, keptAt: () => null, known: true, online: true, piece: { bytes: null, save: jest.fn(), state: 'none' }, places: { 'day-1-0-0': TOKYO }, ready: true, takeCopy: jest.fn(), whole: [TOKYO, NAHA] };
const stop = (key: string, at: typeof TOKYO | null): PagerMapStop => ({ at, key, label: key, look: 'ahead', open: at && { at, query: at.name }, title: at?.name ?? '' });
const LARGE: LargeMapStop[] = [{ key: 'a', label: 'Stop 1 of 1: Naha', lat: NAHA.lat, lng: NAHA.lng, look: 'ahead', name: 'Naha', number: 1, open: { at: NAHA, query: 'Naha' }, title: 'Naha' }];
const offline = { check: true, line: 'NONE', online: false };

type Kind = 'large' | 'small, a day with no place' | 'small, a day with its pin';
const KINDS: Kind[] = ['small, a day with its pin', 'small, a day with no place', 'large'];
const pageOf = (kind: Kind, map: Partial<TripMap>) => (
  <ThemeProvider theme={customerTheme}>
    {kind === 'large' ? (
      <LargeMap initial="a" map={{ ...MAP, ...map }} onClose={() => undefined} stops={LARGE} />
    ) : (
      <MapPager initialIndex={0} map={{ ...MAP, ...map }} pageKey={(page) => page} pageStops={[0, 1]} pages={['one', 'two']} renderCard={() => <View />} stops={kind.endsWith('pin') ? [stop('one', NAHA), stop('two', TOKYO)] : [stop('one', null), stop('two', TOKYO)]} />
    )}
  </ThemeProvider>
);
const words = () => screen.queryAllByText('The map needs internet').length > 0;
/** Each second whether the words are up, and only where that changes: "off", "on", "on off". */
let log: string[] = [];
const wait = async (seconds: number) => {
  for (let at = 0; at < seconds * 4; at += 1) {
    await act(async () => jest.advanceTimersByTimeAsync(250));
    const now = words() ? 'on' : 'off';
    if (log.at(-1) !== now) log.push(now);
  }
};
const open = async (kind: Kind, map: Partial<TripMap> = {}) => {
  const { rerender } = await render(pageOf(kind, map));
  if (kind === 'large') {
    await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
    await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
  } else await fireEvent(screen.getAllByTestId('pager-card')[0]!, 'layout', { nativeEvent: { layout: { height: 150, width: 300, x: 0, y: 0 } } });
  return (next: Partial<TripMap>) => rerender(pageOf(kind, { ...map, ...next }));
};
/** The map says that it waits for nothing more, as it does too when all that it asked for has failed. */
const idle = () =>
  act(async () => {
    mockNative.onDidFinishRenderingFrameFully?.();
    mockNative.onDidFinishRenderingMapFully?.();
  });

const before = { fetch: globalThis.fetch, window: Dimensions.get('window') };
let server: 'answers' | 'silent' = 'silent';
const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
beforeEach(async () => {
  jest.useFakeTimers();
  said.mockClear();
  [log, mockMade, mockThings, server] = [[], 0, nothing, 'silent'];
  globalThis.fetch = (async () => {
    if (server === 'silent') throw new TypeError('Network request failed');
    return { ok: true };
  }) as unknown as typeof fetch;
  const window = { fontScale: 1, height: 874, scale: 3, width: 402 };
  await act(async () => Dimensions.set({ screen: window, window }));
});
afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = before.fetch;
});
afterAll(() => act(async () => Dimensions.set({ screen: before.window, window: before.window })));

describe.each(KINDS)('%s', (kind) => {
  it.each([
    ['nothing at all', nothing],
    ['one road of a coarser square', stray],
    ['the patch of a town seen before', patch],
  ])('says that it needs internet with no line, over %s, once, for as long as it is so', async (_what, things) => {
    mockThings = things;
    await open(kind, offline);
    await wait(4);
    expect(words()).toBe(false);
    await wait(2.5);
    expect(words()).toBe(true);
    await idle();
    await wait(60);
    expect(log).toEqual(['off', 'on']);
    expect(said).toHaveBeenCalledTimes(1);
    expect(mockMade).toBe(1);
  });

  it('says so on a weak line until the ground is there, once, and loses nothing that is on its way', async () => {
    server = 'answers';
    await open(kind, { line: 'WIFI' });
    await wait(8);
    mockThings = stray;
    await wait(80);
    expect(log).toEqual(['off', 'on']);
    mockThings = ground;
    await wait(1.5);
    expect(words()).toBe(false);
    await wait(60);
    expect(log).toEqual(['off', 'on', 'off']);
    expect(mockMade).toBe(1);
  });

  it('does not flash on a line that trickles, stops and trickles again', async () => {
    server = 'answers';
    const again = await open(kind, { line: 'CELLULAR' });
    for (const things of [nothing, stray, nothing, patch, stray, nothing, stray]) {
      mockThings = things;
      await wait(7);
    }
    mockThings = ground;
    await wait(3);
    for (const things of [stray, ground, nothing, ground]) {
      mockThings = things;
      await wait(7);
    }
    await again({ line: 'WIFI' });
    await wait(20);
    expect(log).toEqual(['off', 'on', 'off']);
    expect(said).toHaveBeenCalledTimes(1);
    expect(mockMade).toBe(1);
  });

  it('asks anew as the line comes back, and the words go with the ground', async () => {
    mockThings = stray;
    const again = await open(kind, offline);
    await wait(8);
    server = 'answers';
    await again({ check: false, line: 'WIFI', online: true });
    expect(mockMade).toBe(2);
    await wait(1);
    mockThings = ground;
    await wait(1.5);
    expect(words()).toBe(false);
    await wait(60);
    expect(log).toEqual(['off', 'on', 'off']);
    expect(mockMade).toBe(2);
  });

  it('asks once more when another line takes over three seconds later and cuts off what was coming', async () => {
    mockThings = stray;
    const again = await open(kind, offline);
    await wait(8);
    server = 'answers';
    await again({ check: false, line: 'CELLULAR', online: true });
    await wait(3);
    expect(mockMade).toBe(2);
    await again({ check: false, line: 'WIFI', online: true });
    expect(mockMade).toBe(3);
    await wait(120);
    expect(mockMade).toBe(3);
    expect(log).toEqual(['off', 'on']);
  });

  it('is made anew where it has given up and the server answers, twice at the most, and is then taken for a place with nothing to draw', async () => {
    server = 'answers';
    await open(kind, { line: 'WIFI' });
    await wait(6);
    expect(words()).toBe(true);
    for (const made of [2, 3]) {
      await idle();
      await wait(13);
      expect(mockMade).toBe(made);
    }
    await idle();
    await wait(13);
    expect(words()).toBe(false);
    await wait(600);
    expect(mockMade).toBe(3);
    expect(log).toEqual(['off', 'on', 'off']);
  });

  it('is made anew where it waits for ever, but not before a slow line has had its time', async () => {
    server = 'answers';
    await open(kind, { line: 'WIFI' });
    await wait(180);
    expect(mockMade).toBe(1);
    await wait(80);
    expect(mockMade).toBe(2);
    await wait(3600);
    expect(mockMade).toBe(3);
    expect(log).toEqual(['off', 'on']);
  });

  it('is made anew once when a line that did not answer wakes, and the slow line is then given its time', async () => {
    await open(kind, { line: 'WIFI' });
    await wait(125);
    expect(mockMade).toBe(1);
    server = 'answers';
    await wait(20);
    expect(mockMade).toBe(2);
    await wait(140);
    expect(mockMade).toBe(2);
  });

  it('takes a line of which nothing is told for a moment for no other', async () => {
    server = 'answers';
    const again = await open(kind, {});
    await wait(6);
    for (const line of ['WIFI', undefined, 'WIFI']) {
      await again({ line });
      await wait(3);
    }
    expect(mockMade).toBe(1);
  });

  it('makes no other map on a line that never answers', async () => {
    await open(kind, { line: 'WIFI' });
    await idle();
    await wait(1200);
    expect(mockMade).toBe(1);
    expect(log).toEqual(['off', 'on']);
  });

  it.each([
    ['the open sea', () => own().map(seaOf)],
    ['its own ground', ground],
  ])('says nothing over %s, on any line or none', async (_what, things) => {
    mockThings = things;
    const again = await open(kind, { line: 'WIFI' });
    await wait(20);
    await again(offline);
    await wait(20);
    expect(log).toEqual(['off']);
    expect(mockMade).toBe(1);
  });

  it('says nothing with a map saved on the phone, whatever the line does', async () => {
    const saved = kind === 'large' ? { keptAt: () => ({ tiles: 't' }) } : { from: { tiles: 't' } };
    const again = await open(kind, { ...saved, check: false, line: 'WIFI' });
    await wait(20);
    for (const line of [{ line: 'NONE', online: false }, { line: 'CELLULAR', online: true }, { line: 'WIFI', online: true }]) {
      await again(line);
      await wait(20);
    }
    expect(log).toEqual(['off']);
  });
});
