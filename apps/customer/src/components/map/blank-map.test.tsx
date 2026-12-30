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
let mockNative: Record<string, ((event?: object) => void) | undefined> = {};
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
const large = (key: string, number: number, at: typeof TOKYO): LargeMapStop => ({ key, label: `Stop ${number}: ${at.name}`, lat: at.lat, lng: at.lng, look: 'ahead', name: at.name, number, open: { at, query: at.name }, title: at.name });
const LARGE = [large('a', 1, NAHA)];
const offline = { check: true, line: 'NONE', online: false };

type Kind = 'large' | 'small, a day with no place' | 'small, a day with its pin';
const KINDS: Kind[] = ['small, a day with its pin', 'small, a day with no place', 'large'];
const pageOf = (kind: Kind, map: Partial<TripMap>, stops = LARGE) => (
  <ThemeProvider theme={customerTheme}>
    {kind === 'large' ? (
      <LargeMap initial="a" map={{ ...MAP, ...map }} onClose={() => undefined} stops={stops} />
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
const open = async (kind: Kind, map: Partial<TripMap> = {}, stops = LARGE) => {
  const { rerender } = await render(pageOf(kind, map, stops));
  if (kind === 'large') {
    await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
    await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
  } else await fireEvent(screen.getAllByTestId('pager-card')[0]!, 'layout', { nativeEvent: { layout: { height: 150, width: 300, x: 0, y: 0 } } });
  return (next: Partial<TripMap>) => rerender(pageOf(kind, { ...map, ...next }, stops));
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

  /** The map made as the line comes back asks on a dead connection: it brings nothing and never calls itself idle. The next one draws. */
  const deadUntil = (made: number) => () => (mockMade >= made ? ground() : nothing());

  it.each(['CELLULAR', 'WIFI'])('is made anew soon where the first map on a line that is back (%s) waits for nothing', async (line) => {
    const again = await open(kind, offline);
    await wait(13);
    mockThings = deadUntil(3);
    server = 'answers';
    await again({ check: false, line, online: true });
    expect(mockMade).toBe(2);
    await wait(14);
    expect(mockMade).toBe(2);
    await wait(3);
    expect(mockMade).toBe(3);
    expect(words()).toBe(false);
    await wait(600);
    expect(log).toEqual(['off', 'on', 'off']);
    expect(said).toHaveBeenCalledTimes(1);
    expect(mockMade).toBe(3);
  });

  it('is made anew soon only once for each line that is back, and not at all while its server does not answer', async () => {
    const again = await open(kind, offline);
    await wait(8);
    // Which line it is may be told late.
    await again({ check: false, line: undefined, online: true });
    await wait(1);
    await again({ check: false, line: 'CELLULAR', online: true });
    await wait(60);
    expect(mockMade).toBe(2);
    await again(offline);
    server = 'answers';
    for (const made of [4, 6]) {
      await again({ check: false, line: 'CELLULAR', online: true });
      await wait(170);
      expect(mockMade).toBe(made);
      await again(offline);
      await wait(5);
    }
    expect(log).toEqual(['off', 'on']);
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
    // The one made then may ask on a dead connection too: one more, and no loop.
    await wait(14);
    expect(mockMade).toBe(3);
    await wait(106);
    expect(mockMade).toBe(4);
    expect(log).toEqual(['off', 'on']);
  });

  it.each([1, 3, 8])('has its map soon where Wi-Fi takes over %i s after mobile data came back, and both maps made then wait for nothing', async (later) => {
    const again = await open(kind, offline);
    await wait(13);
    mockThings = deadUntil(4);
    server = 'answers';
    await again({ check: false, line: 'CELLULAR', online: true });
    await wait(later);
    await again({ check: false, line: 'WIFI', online: true });
    await wait(14);
    expect(mockMade).toBe(3);
    await wait(8);
    expect(words()).toBe(false);
    await wait(600);
    expect(mockMade).toBe(4);
    expect(log).toEqual(['off', 'on', 'off']);
  });

  it('has its map soon on a line that stays, after three of the same kind that came for a moment and went', async () => {
    const again = await open(kind, offline);
    await wait(8);
    server = 'answers';
    for (let time = 0; time < 3; time += 1) {
      await again({ check: false, line: 'CELLULAR', online: true });
      await wait(16);
      await again(offline);
      await wait(13);
    }
    const made = mockMade;
    // The first map on the line that stays is dead as well.
    mockThings = deadUntil(made + 2);
    await again({ check: false, line: 'CELLULAR', online: true });
    await wait(17);
    expect(words()).toBe(false);
    await wait(600);
    expect(mockMade).toBe(made + 2);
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

describe('a hand on the large map', () => {
  type At = typeof mockAt;
  const tell = (name: 'onRegionDidChange' | 'onRegionIsChanging', userInteraction: boolean) => act(async () => mockNative[name]?.({ nativeEvent: { bearing: 0, bounds: [0, 0, 0, 0], center: [mockAt.lng, mockAt.lat], pitch: 0, userInteraction, zoom: mockAt.zoom } }));
  const goes = async (to: At, by = true) => {
    mockAt = to;
    await tell('onRegionIsChanging', by);
  };
  const aside = (at: At, screens = 1): At => ({ ...at, lng: at.lng + (screens * 402 * 360) / (512 * 2 ** at.zoom) });
  const closer = (at: At, by = 1.5): At => ({ ...at, zoom: at.zoom + by });
  const KEPT = { keptAt: () => ({ tiles: 'file:///kept' }) };
  /** It stands where the hand left it, with no word and no other map. */
  const stands = (at: At) => expect({ at: mockAt, log, made: mockMade }).toEqual({ at, log: ['off'], made: 1 });
  beforeEach(() => {
    server = 'answers';
    mockThings = ground;
  });

  describe.each([
    ['saved', KEPT],
    ['not saved', {}],
  ])('of a trip %s, on a good line', (_saved, copy) => {
    it.each([
      ['dragged', 'still held', aside],
      ['dragged', 'let go', aside],
      ['dragged', 'let go, told as no hand', aside],
      ['pinched', 'still held', closer],
      ['pinched', 'let go', closer],
      ['pinched', 'let go, told as no hand', closer],
    ] as const)('leaves the map alone, %s and %s', async (_name, how, move) => {
      await open('large', { line: 'WIFI', ...copy });
      await idle();
      await wait(how === 'still held' ? 4 : 2);
      const to = move(mockAt);
      await goes(to);
      if (how !== 'still held') await tell('onRegionDidChange', how === 'let go');
      await wait(3);
      if (how === 'still held') await tell('onRegionDidChange', true);
      await wait(6);
      stands(to);
    });

    it('leaves it alone as it glides on after a fling, past the fifth second', async () => {
      await open('large', { line: 'WIFI', ...copy });
      await wait(3);
      for (let step = 0; step < 16; step += 1) {
        await goes(aside(mockAt, 0.4), step < 3);
        await wait(0.25);
      }
      await tell('onRegionDidChange', false);
      const to = mockAt;
      await wait(6);
      stands(to);
    });

    it('leaves it alone after a double tap', async () => {
      await open('large', { line: 'WIFI', ...copy });
      await wait(4.5);
      await goes(closer(mockAt, 0.5), false);
      await wait(0.25);
      await goes(closer(mockAt, 0.5), false);
      await tell('onRegionDidChange', false);
      const to = mockAt;
      await wait(8);
      stands(to);
    });

    it('goes by the ground that was there as the hand took hold, where the hand then leaves for land that is slow to come', async () => {
      await open('large', { line: 'WIFI', ...copy });
      await wait(3);
      const to = aside(mockAt, 6);
      await goes(aside(mockAt, 0.02));
      mockThings = nothing;
      await goes(to);
      await tell('onRegionDidChange', true);
      await wait(12);
      stands(to);
    });
  });

  it.each([
    ['has its ground', ground, ['off']],
    ['has none', nothing, ['off', 'on']],
  ])('goes to a stop that is tapped as the map glides, and says of it what is so: it %s', async (_what, things, said) => {
    await open('large', { line: 'WIFI' }, [large('a', 1, NAHA), large('b', 2, TOKYO)]);
    await idle();
    await wait(3);
    await goes(aside(mockAt));
    await goes(aside(mockAt), false);
    const glides = mockAt;
    await fireEvent.press(screen.getByRole('button', { name: 'Stop 2: Tokyo' }));
    const there = mockAt;
    // The glide's own last word comes late, then the camera's.
    mockAt = glides;
    await tell('onRegionDidChange', false);
    await goes(glides, false);
    mockThings = things;
    mockAt = there;
    await tell('onRegionDidChange', false);
    await wait(12);
    expect({ at: mockAt, log, made: mockMade }).toEqual({ at: there, log: said, made: 1 });
    expect(there.lat).toBeCloseTo(TOKYO.lat, 0);
  });

  it('stays where a hand leaves it with no line, over land the phone has not got', async () => {
    const again = await open('large', { line: 'WIFI' });
    await idle();
    await wait(6);
    await again(offline);
    const to = aside(mockAt, 6);
    await goes(aside(mockAt, 0.02));
    mockThings = nothing;
    await goes(to);
    await tell('onRegionDidChange', true);
    await wait(30);
    stands(to);
    // Nor does the line take it back as it comes and goes.
    await again({});
    await wait(10);
    await again(offline);
    await wait(10);
    stands(to);
  });
});
