import { customerDarkTheme, customerTheme, ThemeProvider } from '@citius/ui';
import { act, render } from '@testing-library/react-native';

import { useLetters } from '@/features/map/letters';
import { MAP_LAYERS, NAME_LAYERS } from '@/features/map/style';

import StopMap, { type StopMapProps } from './stop-map';

jest.mock('@/features/map/letters', () => ({ useLetters: jest.fn() }));
const mockLetters = jest.mocked(useLetters);
const LETTERS = 'file:///letters/{fontstack}/{range}.pbf';

const at = (zoom: number) => ({ nativeEvent: { center: [75.8, 26.9] as [number, number], zoom } });

interface NativeProps {
  onRegionDidChange?: (event: ReturnType<typeof at>) => void;
  onRegionIsChanging?: (event: ReturnType<typeof at>) => void;
  mapStyle?: { glyphs?: string; layers: { id: string; type: string }[]; sources: Record<string, unknown> };
  onDidFinishRenderingFrameFully?: () => void;
  onDidFinishRenderingMapFully?: () => void;
}
let mockNative: NativeProps = {};
let mockClosest = 0;
let mockHeights: { maxzoom: number; tiles: string[] } | null = null;
const mockLayers = new Map<string, { layout?: Record<string, unknown>; type: string }>();
let mockData: GeoJSON.FeatureCollection | null = null;
const mockJump = jest.fn();
const mockQuery = jest.fn<Promise<unknown[]>, [unknown]>();
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    Camera: ({ maxZoom, ref }: any) => {
      mockClosest = maxZoom;
      useImperativeHandle(ref, () => ({ easeTo: jest.fn(), flyTo: jest.fn(), jumpTo: mockJump }));
      return null;
    },
    GeoJSONSource: ({ children, data }: any) => {
      mockData = data;
      return children;
    },
    Layer: (props: any) => {
      mockLayers.set(props.id, props);
      return null;
    },
    RasterDEMSource: ({ children, ...props }: any) => {
      mockHeights = props;
      return children;
    },
    Map: ({ children, ref, ...props }: any) => {
      mockNative = props;
      useImperativeHandle(ref, () => ({ queryRenderedFeatures: mockQuery }));
      return children;
    },
  };
});

const VIEW = { lat: 34.1, lng: 74.8, zoom: 12 };
const STOPS: StopMapProps['stops'] = [{ key: 'a', lat: 34.1, lng: 74.8, look: 'ahead', name: 'Dal Lake', number: 1 }];
const drawn = jest.fn();
const show = (from: StopMapProps['from'] = null, theme = customerTheme) =>
  render(
    <ThemeProvider theme={theme}>
      <StopMap at="a" from={from} onDrawn={drawn} stops={STOPS} view={VIEW} wordless />
    </ThemeProvider>,
  );
const mapFull = () => act(async () => mockNative.onDidFinishRenderingMapFully?.());
const frameFull = () => act(async () => mockNative.onDidFinishRenderingFrameFully?.());

beforeEach(() => {
  jest.clearAllMocks();
  mockQuery.mockResolvedValue([]);
  mockLetters.mockReturnValue(LETTERS);
  mockLayers.clear();
  mockHeights = null;
  mockNative = {};
});

describe('the names of the map', () => {
  it('leave the whole of every pin and of what the app writes on it alone', async () => {
    await show();
    // The room a word keeps: its own box, and its padding all round. A number is 7 wide at the least, and its line 13 high.
    const keeps = (id: string) => {
      const { layout } = mockLayers.get(id)!;
      expect(layout).not.toHaveProperty('text-ignore-placement');
      expect(layout).toMatchObject({ 'text-allow-overlap': true });
      return Number(layout!['text-padding']);
    };
    // A pin is 15 from its middle to its edge, the ring 20.
    expect(3.5 + keeps('pin-number')).toBeGreaterThanOrEqual(14.5);
    expect(3.5 + keeps('pin-on-number')).toBeGreaterThanOrEqual(19.5);
    expect(keeps('pin-name')).toBeGreaterThan(0);
    expect(keeps('pin-on-name')).toBeGreaterThan(0);
  });
});

describe('when the map is said to be drawn', () => {
  it('is never at its first full picture: it draws again, with new data and a hair closer in, and has its names', async () => {
    await show();
    await frameFull();
    const before = mockData;
    await mapFull();
    expect(drawn).not.toHaveBeenCalled();
    expect(mockJump).toHaveBeenCalledTimes(1);
    expect(mockJump).toHaveBeenLastCalledWith({ center: [74.8, 34.1], zoom: expect.closeTo(12.001, 6) });
    expect(mockData).not.toEqual(before);
    // No name is placed: asked to draw again, and still not said.
    await frameFull();
    expect(drawn).not.toHaveBeenCalled();
    expect(mockJump).toHaveBeenCalledTimes(2);
    mockQuery.mockResolvedValue([{}]);
    await frameFull();
    expect(drawn).toHaveBeenCalledTimes(1);
    // At rest it is asked nothing more.
    const asked = mockQuery.mock.calls.length;
    await frameFull();
    expect(mockQuery).toHaveBeenCalledTimes(asked);
    await mapFull();
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(mockJump).toHaveBeenCalledTimes(2);
  });

  it('is said for a place with no name in sight too, after a few draws', async () => {
    await show();
    await mapFull();
    for (let turn = 0; turn < 2; turn += 1) await frameFull();
    expect(drawn).not.toHaveBeenCalled();
    await frameFull();
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it('is said in the end when the map draws no more, and never before a first full picture', async () => {
    jest.useFakeTimers();
    try {
      await show();
      await act(async () => jest.advanceTimersByTime(60_000));
      expect(drawn).not.toHaveBeenCalled();
      await mapFull();
      await act(async () => jest.advanceTimersByTime(1500));
      expect(drawn).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the hills', () => {
  const draw = async () => {
    mockQuery.mockResolvedValue([{}]);
    await mapFull();
    await frameFull();
  };

  it.each([['by day', customerTheme], ['by night', customerDarkTheme]])('come only into a map that has drawn, so it never waits for a height, %s', async (_, theme) => {
    await show(null, theme);
    await frameFull();
    await mapFull();
    // Still drawing: neither the map's own style nor its layers know of any hill.
    expect(mockHeights).toBeNull();
    expect(mockLayers.has('hills')).toBe(false);
    expect(JSON.stringify(mockNative.mapStyle)).not.toMatch(/hill|raster|elevation/i);
    mockQuery.mockResolvedValue([{}]);
    await frameFull();
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(mockHeights).toMatchObject({ encoding: 'terrarium', maxzoom: 11, tiles: [expect.stringMatching(/^https:.*\{z\}\/\{x\}\/\{y\}\.png$/)] });
    expect(mockLayers.get('hills')).toMatchObject({ beforeId: 'water', paint: { 'hillshade-shadow-color': theme.color.mapHillShade }, type: 'hillshade' });
  });

  it('are never asked about when the page wants to know whether there is a map', async () => {
    await show();
    await draw();
    const asked = mockQuery.mock.calls.flatMap(([options]) => (options as { layers: string[] }).layers);
    expect(asked.length).toBeGreaterThan(0);
    expect([...asked, ...MAP_LAYERS, ...NAME_LAYERS]).not.toContain('hills');
  });

  it('are read from the phone for a saved map that has the heights, and else not there: never from the network', async () => {
    const saved = { tiles: 'file:///trip/{z}/{x}/{y}.pbf' };
    const { unmount } = await show(saved);
    await draw();
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(mockHeights).toBeNull();
    await unmount();
    await show({ ...saved, hills: 'file:///trip/{z}/{x}/{y}.png' });
    await draw();
    expect(mockHeights).toMatchObject({ tiles: ['file:///trip/{z}/{x}/{y}.png'] });
  });
});

describe('the letters', () => {
  it('are waited for, for a moment, and are then the phone’s own', async () => {
    mockLetters.mockReturnValue(undefined);
    const { rerender } = await show();
    expect(mockNative.mapStyle).toBeUndefined();
    mockLetters.mockReturnValue(LETTERS);
    await rerender(
      <ThemeProvider theme={customerTheme}>
        <StopMap at="a" from={null} onDrawn={drawn} stops={STOPS} view={VIEW} wordless />
      </ThemeProvider>,
    );
    expect(mockNative.mapStyle!.glyphs).toBe(LETTERS);
  });

  it('that could not be laid out leave a map with no words, for one that asks for them would never draw', async () => {
    mockLetters.mockReturnValue(null);
    await show();
    expect(mockNative.mapStyle).not.toHaveProperty('glyphs');
    expect(mockNative.mapStyle!.layers.filter(({ type }) => type === 'symbol')).toEqual([]);
    expect([...mockLayers.values()].map(({ type }) => type)).toEqual(['circle', 'circle', 'circle']);
  });
});

describe('a name that a pin carries', () => {
  const NISHAT = { ...STOPS[0]!, key: 'b', name: 'Nishat Bagh', number: 2 };
  const map = (props: Partial<StopMapProps>) => (
    <ThemeProvider theme={customerTheme}>
      <StopMap at="a" from={null} stops={STOPS} view={VIEW} {...props} />
    </ThemeProvider>
  );
  const left = () => JSON.stringify(mockNative.mapStyle!.layers.filter(({ type }) => type === 'symbol'));

  it('is left out by the large map, which has all its pins, and a town with no pin there keeps its own', async () => {
    const { rerender } = await render(map({ free: true, stops: [...STOPS, NISHAT] }));
    expect(left()).toContain('Dal Lake');
    expect(left()).toContain('Nishat Bagh');
    expect(left()).not.toContain('Gulmarg');
    // Another pin picked is no other style: the map is not drawn anew.
    const before = mockNative.mapStyle;
    await rerender(map({ at: 'b', free: true, stops: [NISHAT, ...STOPS] }));
    expect(mockNative.mapStyle).toBe(before);
  });

  it('stays on the small map, whose pins come and go: a name left out there could be missing where its pin is not', async () => {
    await render(map({ wordless: true }));
    expect(left()).not.toContain('Dal Lake');
  });
});

describe('how close a hand may bring the map', () => {
  const showFree = () =>
    render(
      <ThemeProvider theme={customerTheme}>
        <StopMap at="a" free from={null} stops={STOPS} view={VIEW} />
      </ThemeProvider>,
    );
  /** `count` roads and buildings on the whole screen, and `middle` in the middle of it. */
  const around = (count: number, middle = 0) => mockQuery.mockImplementation(async (box) => Array.from({ length: Array.isArray(box) ? middle : count }, () => ({})));
  const move = (zoom: number) => act(async () => mockNative.onRegionIsChanging?.(at(zoom)));

  it('opens to the doors of a town while the fingers still move, and there never looks at the whole screen', async () => {
    around(3000, 180);
    await showFree();
    expect(mockClosest).toBe(14);
    await move(13.2);
    expect(mockClosest).toBe(17);
    expect(mockQuery.mock.calls.every(([box]) => Array.isArray(box))).toBe(true);
  });

  it('stops at a lake, but takes nothing for bare before the map is whole, and never pushes the fingers back', async () => {
    around(3);
    await showFree();
    await move(13.5);
    expect(mockClosest).toBe(14);
    await mapFull();
    expect(mockClosest).toBe(13.5);
    around(6);
    await move(13.5);
    expect(mockClosest).toBeCloseTo(13.63, 2);
  });

  it('lets the app itself look as close as it means to, as where the phone keeps few squares of a place', async () => {
    around(0);
    await render(
      <ThemeProvider theme={customerTheme}>
        <StopMap at="a" free from={null} stops={STOPS} view={{ ...VIEW, zoom: 15.5 }} />
      </ThemeProvider>,
    );
    expect(mockClosest).toBe(15.5);
  });

  it('asks nothing from far out, where the map has not all its roads, nor on the small map', async () => {
    around(0);
    await showFree();
    await move(11);
    expect(mockQuery).not.toHaveBeenCalled();
    await show();
    expect(mockNative.onRegionIsChanging).toBeUndefined();
  });
});
