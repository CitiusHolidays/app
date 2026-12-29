import { customerTheme, ThemeProvider } from '@citius/ui';
import { act, render } from '@testing-library/react-native';

import StopMap, { type StopMapProps } from './stop-map';

interface NativeProps {
  onDidFinishRenderingFrameFully?: () => void;
  onDidFinishRenderingMapFully?: () => void;
}
let mockNative: NativeProps = {};
const mockLayers = new Map<string, { layout?: Record<string, unknown>; type: string }>();
let mockData: GeoJSON.FeatureCollection | null = null;
const mockJump = jest.fn();
const mockQuery = jest.fn<Promise<unknown[]>, [unknown]>();
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    Camera: ({ ref }: any) => {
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
const show = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <StopMap at="a" from={null} onDrawn={drawn} stops={STOPS} view={VIEW} wordless />
    </ThemeProvider>,
  );
const mapFull = () => act(async () => mockNative.onDidFinishRenderingMapFully?.());
const frameFull = () => act(async () => mockNative.onDidFinishRenderingFrameFully?.());

beforeEach(() => {
  jest.clearAllMocks();
  mockQuery.mockResolvedValue([]);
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
    expect(mockNative.onDidFinishRenderingFrameFully).toBeUndefined();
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
