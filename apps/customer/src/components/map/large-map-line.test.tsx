import { customerTheme, ThemeProvider } from '@citius/ui';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import type { SavedMap } from '@/features/map/saved-map';
import type { TripMap } from '@/features/map/use-trip-map';

import { LargeMap, type LargeMapStop } from './large-map';
import StopMap, { type StopMapProps } from './stop-map';

/** The large map on a line that is there and does not answer. */

let mockNative: { onDidFinishRenderingFrameFully?: () => void; onDidFinishRenderingMapFully?: () => void } = {};
/** What the map has drawn, when it is asked. */
let mockDrawn: unknown[] = [];
/** What each list of layers finds, where that matters. */
let mockFind: ((options: unknown) => unknown[] | Promise<unknown[]>) | null = null;
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    Camera: () => null,
    GeoJSONSource: () => null,
    Layer: () => null,
    Map: ({ ref, ...props }: any) => {
      mockNative = props;
      jest.requireActual('react').useEffect(() => void (mockMade += 1), []);
      useImperativeHandle(ref, () => ({ queryRenderedFeatures: async (options: unknown) => (mockFind ? mockFind(options) : mockDrawn) }));
      return null;
    },
  };
});
// The map itself, without the wait for its code, which Jest cannot follow.
jest.mock('./lazy-map', () => ({ LazyMap: (props: StopMapProps) => mockStopMap(props) }));
const mockFrom = jest.fn();
const mockStopMap = (props: StopMapProps) => {
  mockFrom(props.from);
  return <StopMap {...props} />;
};
jest.mock('@/features/map/letters', () => ({ useLetters: () => null }));
jest.mock('expo-router', () => ({ usePathname: () => '/trip/trip-1/plan' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 59 }) }));
let mockLanguage = 'en';
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  return { useI18n: () => createI18n(languageFor(mockLanguage)) };
});
const mockOpenPlace = jest.fn();
jest.mock('@/features/map/links', () => ({ openPlace: (place: unknown) => mockOpenPlace(place) }));
jest.mock('@/lib/open-url', () => ({ openUrl: jest.fn() }));
/** How many maps were made. */
let mockMade = 0;
let mockAnswer: ((woke: boolean) => void) | null = null;
jest.mock('@/features/map/maps-answer', () => ({
  whenMapsAnswer: (answer: (woke: boolean) => void) => {
    mockAnswer = answer;
    return () => undefined;
  },
}));

const KEPT: SavedMap = { tiles: 't' };
const MAP: TripMap = { check: false, from: null, keptAt: () => null, known: true, online: true, piece: { bytes: null, save: jest.fn(), state: 'none' }, places: {}, ready: true, takeCopy: jest.fn(), whole: [] };
const stop = (key: string, number: number, title: string, lat: number): LargeMapStop => ({ key, label: `Stop ${number} of 2: ${title}`, lat, lng: 75.8507, look: 'ahead', name: title, number, open: { lat, lng: 75.8507, name: title } as unknown as LargeMapStop['open'], title });
const STOPS = [stop('a', 1, 'Amber Fort', 26.9859), stop('b', 2, 'Hawa Mahal', 26.924)];

const LINE = /needs internet|इंटरनेट/;
const line = () => screen.queryByText(LINE);
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const open = async (map: Partial<TripMap> = {}, stops = STOPS, late = 0) => {
  const page = (more: Partial<TripMap> = {}) => (
    <ThemeProvider theme={customerTheme}>
      <LargeMap initial="a" map={{ ...MAP, ...map, ...more }} onClose={() => undefined} stops={stops} />
    </ThemeProvider>
  );
  const { rerender } = await render(page());
  await wait(late);
  await fireEvent(screen.getByTestId('large-map'), 'layout', { nativeEvent: { layout: { height: 874, width: 402, x: 0, y: 0 } } });
  await fireEvent(screen.getByTestId('large-map-words'), 'layout', { nativeEvent: { layout: { height: 240, width: 402, x: 0, y: 634 } } });
  return (more: Partial<TripMap>) => rerender(page(more));
};
const mapComes = async () => {
  mockDrawn = [{}];
  await act(async () => mockNative.onDidFinishRenderingMapFully?.());
  await act(async () => mockNative.onDidFinishRenderingFrameFully?.());
};

const announced = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockAnswer = null;
  mockMade = 0;
  mockDrawn = [];
  mockFind = null;
  mockLanguage = 'en';
});
afterEach(() => jest.useRealTimers());

it.each([
  ['en', 'The map needs internet'],
  ['hi', 'नक्शे के लिए इंटरनेट चाहिए'],
])('says in %s that the map needs internet, once, after five seconds with none, and the stops still work', async (language, words) => {
  mockLanguage = language;
  await open();
  // Where to go is there from the start.
  expect(screen.getByText('Amber Fort')).toBeOnTheScreen();
  await wait(4900);
  expect(line()).toBeNull();
  await wait(200);
  expect(line()).toHaveTextContent(words);
  for (let more = 0; more < 6; more += 1) await wait(5000);
  expect(line()).toBeOnTheScreen();
  expect(announced.mock.calls).toEqual([[words]]);
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: Hawa Mahal' }));
  await fireEvent.press(screen.getAllByRole('button').at(-1)!);
  expect(mockOpenPlace).toHaveBeenCalledWith(STOPS[1]!.open);
});

it('lies over the map, clear of the touch, so that nothing moves', async () => {
  await open();
  await wait(5100);
  let holder = line()!.parent;
  while (holder && holder.props.accessibilityLiveRegion !== 'polite') holder = holder.parent;
  expect(holder!.props.pointerEvents).toBe('none');
  expect(StyleSheet.flatten(holder!.parent!.props.style)).toMatchObject({ alignItems: 'flex-start', position: 'absolute' });
});

it('has the band under the clock over the map, and the close button over the band', async () => {
  await open();
  const all = screen.getByTestId('large-map').children as { props: { testID?: string } }[];
  const at = all.findIndex(({ props }) => props.testID === 'clock-band');
  expect(at).toBe(1);
  expect(all[at + 1]).toContainElement(screen.getByRole('button', { name: 'Close' }));
});

it('takes the line away when the map comes, whole or in part, and does not say it again', async () => {
  await open();
  await wait(5100);
  expect(line()).not.toBeNull();
  await mapComes();
  expect(line()).toBeNull();
  await wait(20_000);
  expect(line()).toBeNull();
  expect(announced).toHaveBeenCalledTimes(1);
});

it('goes with the first streets, before the map is whole', async () => {
  await open();
  await wait(5100);
  mockDrawn = [{}];
  await wait(1100);
  expect(line()).toBeNull();
});

it('is never there on a slow start, nor where the first streets are up in time', async () => {
  await open();
  await wait(4500);
  await mapComes();
  await wait(20_000);
  expect(line()).toBeNull();
});

it('is never there with a map saved on the phone, not for one picture', async () => {
  const seen = jest.fn();
  announced.mockImplementation(seen);
  await open({ keptAt: () => KEPT });
  for (let at = 0; at < 200; at += 1) {
    await wait(100);
    expect(line()).toBeNull();
  }
  expect(mockFrom).toHaveBeenLastCalledWith(KEPT);
  expect(seen).not.toHaveBeenCalled();
});

it('is there with no line at all and nothing saved, and the map is asked of the network as soon as there is one', async () => {
  const again = await open({ online: false });
  await wait(5100);
  expect(line()).not.toBeNull();
  await again({ online: true });
  // At once, by a new map.
  expect(mockMade).toBe(2);
  await mapComes();
  expect(line()).toBeNull();
});

const FAR = stop('b', 2, 'City Palace', 24.576);
const openTwo = (map: Partial<TripMap>) => open(map, [STOPS[0]!, FAR]);
/** Only the squares north of 26 degrees are kept: tile rows at depth z. */
const northOnly = (tiles: readonly { x: number; y: number; z: number }[]) => (tiles.every(({ y, z }) => y / 2 ** z < 0.426) ? KEPT : null);

it('with no line: a stop the phone holds is drawn, the next one is not held: the line says why it is blank', async () => {
  await openTwo({ keptAt: northOnly, online: false });
  expect(mockFrom).toHaveBeenLastCalledWith(KEPT);
  await mapComes();
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: City Palace' }));
  expect(mockFrom).toHaveBeenLastCalledWith(null);
  mockDrawn = [];
  await wait(20_000);
  expect(line()).not.toBeNull();
});

it('comes too where the map was drawn with a line, which then goes; the next stop is far off and blank', async () => {
  const again = await openTwo({});
  await mapComes();
  await again({ online: false });
  mockDrawn = [];
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: City Palace' }));
  await wait(20_000);
  expect(line()).not.toBeNull();
});

it('the map says it is whole with nothing on it (squares that failed count as there): the line still comes', async () => {
  await openTwo({ online: false });
  mockDrawn = [];
  await act(async () => mockNative.onDidFinishRenderingMapFully?.());
  await wait(20_000);
  expect(line()).not.toBeNull();
});

it('nothing drawn, one stop: the line comes', async () => {
  await openTwo({ online: false });
  await wait(6000);
  expect(line()).not.toBeNull();
});

it('comes on a line that does not answer too, past a stop drawn from the phone’s own copy, and goes back there', async () => {
  await openTwo({ keptAt: northOnly });
  await wait(6000);
  await mapComes();
  expect(mockFrom).toHaveBeenLastCalledWith(KEPT);
  mockDrawn = [];
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: City Palace' }));
  await wait(4900);
  expect(line()).toBeNull();
  await wait(200);
  expect(line()).not.toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 1 of 2: Amber Fort' }));
  expect(line()).toBeNull();
  // The next bare map is looked at anew.
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: City Palace' }));
  await wait(4900);
  expect(line()).toBeNull();
});

it('a line that works, a first place with names but no road, wood or water in sight: no word of internet', async () => {
  await openTwo({ online: true });
  mockFind = (options) => (JSON.stringify(options).includes('name-town') ? [{}] : []);
  await act(async () => mockNative.onDidFinishRenderingMapFully?.());
  await act(async () => mockNative.onDidFinishRenderingFrameFully?.());
  await wait(6000);
  expect(line()).toBeNull();
});

it('no line: a blank far stop, then back to the one that is drawn: the word goes with the map there', async () => {
  const again = await openTwo({});
  await mapComes();
  await again({ online: false });
  mockDrawn = [];
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 2 of 2: City Palace' }));
  await wait(6000);
  expect(line()).not.toBeNull();
  // Back: its squares are still there, and are drawn at once.
  mockDrawn = [{}];
  await fireEvent.press(screen.getByRole('button', { name: 'Stop 1 of 2: Amber Fort' }));
  // Another stop is picked: it goes at once.
  expect(line()).toBeNull();
  await wait(20_000);
  expect(line()).toBeNull();
});

it('no line, the word is up, the line comes back and the map is drawn: the word is gone in about a second', async () => {
  const again = await openTwo({ online: false });
  await act(async () => mockNative.onDidFinishRenderingMapFully?.());
  await wait(7000);
  expect(line()).not.toBeNull();
  await again({ online: true });
  mockDrawn = [{}];
  await act(async () => mockNative.onDidFinishRenderingMapFully?.());
  let ms = 0;
  while (line() && ms < 20_000) {
    await wait(250);
    ms += 250;
  }
  expect(ms).toBeLessThan(1500);
});

it('a slow start: drawn after 4.8 s, no word', async () => {
  await openTwo({ online: true });
  await wait(4800);
  await mapComes();
  await wait(15_000);
  expect(line()).toBeNull();
});

it('waits no longer than five seconds from when the map is up, though the app gives the network up in the meantime', async () => {
  await open({}, STOPS, 600);
  await wait(4900);
  expect(line()).toBeNull();
  await wait(200);
  expect(line()).not.toBeNull();
});

it('stands anew at each stop the map cannot draw, and only once it has been looked at', async () => {
  await openTwo({ online: false });
  await wait(6000);
  expect(line()).not.toBeNull();
  for (const name of ['Stop 2 of 2: City Palace', 'Stop 1 of 2: Amber Fort']) {
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(line()).toBeNull();
    await wait(4900);
    expect(line()).toBeNull();
    await wait(200);
    expect(line()).not.toBeNull();
  }
});

it('asks the map one thing at a time, on a phone that takes seconds to answer', async () => {
  await open();
  const answers: ((found: unknown[]) => void)[] = [];
  mockFind = () => new Promise((resolve) => answers.push(resolve));
  for (let second = 0; second < 9; second += 1) await wait(1000);
  expect(answers).toHaveLength(1);
  await act(async () => answers[0]!([]));
  expect(line()).not.toBeNull();
  // Answered, it is asked again, and no more once there is a map.
  await wait(1000);
  expect(answers).toHaveLength(2);
  await act(async () => answers[1]!([{}]));
  expect(line()).toBeNull();
  for (let second = 0; second < 9; second += 1) await wait(1000);
  expect(answers).toHaveLength(2);
});

describe('a line that comes back under a blank map', () => {
  it('has the map ask again, once each time, and never in a loop', async () => {
    const again = await open({ online: false });
    await wait(6000);
    expect(line()).not.toBeNull();
    expect(mockMade).toBe(1);
    for (const made of [2, 3]) {
      await again({ online: true });
      expect(mockMade).toBe(made);
      // It stays blank: no other map, and the line stands all the while.
      for (let second = 0; second < 60; second += 1) {
        await wait(1000);
        expect(line()).not.toBeNull();
      }
      expect(mockMade).toBe(made);
      await again({ online: false });
      await wait(6000);
      expect(mockMade).toBe(made);
    }
    await again({ online: true });
    mockDrawn = [{}];
    await wait(1100);
    expect(line()).toBeNull();
  });

  it('counts from before the map was found blank, too', async () => {
    const again = await open({ online: false });
    await wait(2000);
    await again({ online: true });
    expect(mockMade).toBe(1);
    await wait(3100);
    expect(mockMade).toBe(2);
    await wait(60_000);
    expect(mockMade).toBe(2);
  });

  it('leaves a map alone that has drawn', async () => {
    const again = await open({ online: false });
    await mapComes();
    await wait(6000);
    await again({ online: true });
    await wait(60_000);
    expect(mockMade).toBe(1);
  });

  it('is heard of on a line that did not answer and does now', async () => {
    await open();
    await wait(6000);
    expect(mockMade).toBe(1);
    await act(async () => mockAnswer!(true));
    expect(mockMade).toBe(2);
    expect(line()).not.toBeNull();
    mockDrawn = [{}];
    await wait(1100);
    expect(line()).toBeNull();
    expect(mockMade).toBe(2);
  });

  it('makes no other map for an answer on a line that is only slow, one soon after a line came back, and one when a line that came back wakes late', async () => {
    const again = await open();
    await wait(6000);
    await act(async () => mockAnswer!(false));
    await wait(60_000);
    expect(mockMade).toBe(1);
    await again({ online: false });
    await again({ online: true });
    expect(mockMade).toBe(2);
    await wait(6000);
    await act(async () => mockAnswer!(false));
    await wait(60_000);
    expect(mockMade).toBe(3);
    await again({ online: false });
    await again({ online: true });
    expect(mockMade).toBe(4);
    await wait(6000);
    await act(async () => mockAnswer!(true));
    await wait(60_000);
    expect(mockMade).toBe(5);
  });
});

it('takes a copy that comes to the phone while the map is blank, and leaves alone one that does without', async () => {
  const saved = { piece: { bytes: null, save: jest.fn(), state: 'saved' }, keptAt: () => KEPT } as const;
  const again = await open();
  await wait(6000);
  expect(line()).not.toBeNull();
  await again(saved);
  expect(mockFrom).toHaveBeenLastCalledWith(KEPT);
  expect(line()).toBeNull();
  await screen.unmount();
  const other = await open();
  await mapComes();
  await other(saved);
  expect(mockFrom).toHaveBeenLastCalledWith(null);
});
