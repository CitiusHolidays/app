import type { TripSummary } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { AppState, Dimensions, Platform, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme, themed } from '@/test/render';

import { clearFlight, closedFrom, type Flight, flightMotion, flightStore, journeysTakes, openThrough, pageGone, pageHere, readyFlight, turnFlight } from './flight';
import { flightCourse } from './flight-course';
import { openingAt } from './flight-geometry';
import { FlightOverlay } from './flight-overlay';
import { TRAVEL } from './flight-pull';

type Handler = (event: Record<string, unknown>) => void;
const mockGesture: { config: Record<string, unknown> } = { config: {} };
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('react-native-screens', () => ({ FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-gesture-handler', () => {
  const { View } = jest.requireActual('react-native');
  return {
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    // On Android this view ignores `pointerEvents` (its view manager has no such prop).
    GestureHandlerRootView: (props: object) => <View {...props} pointerEvents="auto" testID="takes-every-touch" />,
    usePanGesture: (config: Record<string, unknown>) => {
      mockGesture.config = config;
      return {};
    },
  };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));

const { goal, held, progress } = flightMotion;
const unseen = { includeHiddenElements: true };
const back = { height: 60, width: 60, x: 12, y: 60 };
const size = Dimensions.get('window');
const flight = {
  back,
  cardPixelWidth: 1200,
  course: flightCourse({ centre: { x: size.width / 2, y: 320 }, hero: size.height - 96, photo: null, screen: { height: size.height, width: size.width }, unit: 7, up: 0.95 }),
  trip: { cover: null, tripId: 'kashmir' } as TripSummary,
  tripId: 'kashmir',
  up: 0.95,
} satisfies Omit<Flight, 'phase'>;
const on = (name: string) => mockGesture.config[name] as Handler;
const at = (x: number, y: number) => ({ changedTouches: [{ absoluteX: x, absoluteY: y }], numberOfTouches: 1 });
const down = (x: number, y: number) => on('onTouchesDown')(at(x, y));
const move = (y: number) => on('onTouchesMove')(at(200, y));
const up = () => on('onTouchesUp')({ changedTouches: [], numberOfTouches: 0 });
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

/** The layer, its pictures drawn and the trip on its way in for `ms`. */
async function opening(ms: number) {
  await renderWithTheme(<FlightOverlay />);
  await act(async () => openThrough(flight, () => pageHere('kashmir')));
  await act(async () => {
    for (const id of ['flight-back', 'flight-shade', 'flight-frame', 'drawn-sky']) screen.getAllByTestId(id, { includeHiddenElements: true })[0]!.props.onDisplay();
    jest.advanceTimersByTime(40);
  });
  await pass(ms);
}

beforeEach(() => jest.useFakeTimers());
afterEach(async () => {
  await act(async () => clearFlight());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('the layer made ready under a finger', () => {
  afterEach(async () => act(async () => clearFlight()));

  it('leaves every touch to the page below, for a slide or a tap within its three seconds', async () => {
    jest.useFakeTimers();
    await renderWithTheme(<FlightOverlay />);
    await act(async () => readyFlight(flight));
    expect(screen.queryByTestId('takes-every-touch', unseen)).toBeNull();
    expect(screen.getByTestId('flight-root', unseen).props.pointerEvents).toBe('box-none');
    expect(screen.getByTestId('flight-layer', unseen).props.pointerEvents).toBe('none');
    // The finger's own pad waits off the screen.
    const [{ translateX }] = StyleSheet.flatten(screen.getByTestId('flight-touch', unseen).props.style).transform as [{ translateX: number }];
    expect(translateX).toBeGreaterThanOrEqual(size.width);
    jest.useRealTimers();
  });
});

describe('the layer over the app', () => {
  it('is there only for a trip going through its window, and says nothing to a screen reader', async () => {
    await renderWithTheme(<FlightOverlay />);
    expect(screen.queryByTestId('flight-layer', { includeHiddenElements: true })).toBeNull();
    await act(async () => openThrough(flight, jest.fn()));
    expect(screen.getByTestId('flight-layer', { includeHiddenElements: true }).props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' });
  });

  /**
   * What of the layer a finger could land on, by the phone's own rules (a gesture root on Android
   * takes every touch, whatever it is given: see the mock above).
   */
  const inTheWay = () => {
    const found: string[] = [];
    type Node = ReturnType<typeof screen.getByTestId>;
    const visit = (node: Node, under: boolean) => {
      const style = (StyleSheet.flatten(node.props.style) ?? {}) as { transform?: { translateX?: number }[] };
      const off = (style.transform ?? []).some(({ translateX }) => (translateX ?? 0) >= size.width);
      const events = (node.props.pointerEvents as string | undefined) ?? 'auto';
      if (under && !off && (events === 'auto' || events === 'box-only') && node.props.testID) found.push(String(node.props.testID));
      for (const child of node.children) if (typeof child !== 'string') visit(child, under && !off && events !== 'none' && events !== 'box-only');
    };
    visit(screen.getByTestId('flight-root', { includeHiddenElements: true }), true);
    return found;
  };

  it.each(['android', 'ios'] as const)('leaves every touch to the page from the moment the page has taken over, and at rest (%s)', async (system) => {
    const own = Platform.OS;
    Platform.OS = system;
    try {
      await opening(150);
      const again = () => screen.rerender(themed(<FlightOverlay />));
      await again();
      // The finger can still take the move here.
      expect(inTheWay()).toEqual(['flight-touch']);
      for (const ms of [180, 200, 300, 700]) {
        await pass(ms);
        await again();
        expect(inTheWay()).toEqual([]);
      }
      expect(flightStore.get()?.phase).toBe('open');
      expect(screen.getByTestId('flight-touch', { includeHiddenElements: true }).props.pointerEvents).toBe('none');
    } finally {
      Platform.OS = own;
    }
  });

  it('lies over the closing window alone while iOS changes the page, and off the screen once Journeys has its touches', async () => {
    await opening(1300);
    await act(async () => turnFlight(0));
    await pass(420);
    await act(async () => pageGone('kashmir', 'ios'));
    await pass(110);
    /** Where the pad is, its transform worked out about its middle. */
    const pad = async () => {
      await screen.rerender(themed(<FlightOverlay />));
      const parts = Object.assign({}, ...(StyleSheet.flatten(screen.getByTestId('flight-touch', unseen).props.style).transform as object[])) as { scaleX: number; scaleY: number; translateX: number; translateY: number };
      const [width, height] = [size.width * parts.scaleX, size.height * parts.scaleY];
      return { height, width, x: (size.width - width) / 2 + parts.translateX, y: (size.height - height) / 2 + parts.translateY };
    };
    expect(flightMotion.away.get()).toBe(true);
    const window = openingAt(flight.course, progress.get());
    const at = await pad();
    for (const side of ['height', 'width', 'x', 'y'] as const) expect(at[side]).toBeCloseTo(window[side], 3);
    expect(at.width).toBeLessThan(size.width);
    await act(async () => journeysTakes());
    expect((await pad()).x).toBeGreaterThan(size.width);
  });

  it('sets off as the last of its pictures is drawn', async () => {
    await opening(0);
    expect(flightStore.get()?.phase).toBe('out');
  });

  it('is drawn once before it is shown, too faint to see', async () => {
    const opacity = () => (StyleSheet.flatten(screen.getByTestId('flight-layer', { includeHiddenElements: true }).props.style) as { opacity: number }).opacity;
    await renderWithTheme(<FlightOverlay />);
    await act(async () => readyFlight(flight));
    expect(opacity()).toBeGreaterThan(0);
    expect(opacity()).toBeLessThan(0.004);
  });

  it('is never stopped by an impatient tap', async () => {
    await opening(100);
    for (let tap = 0; tap < 5; tap += 1) {
      down(200, 400);
      expect(held.get()).toBe(false);
      await pass(30);
      up();
    }
    await pass(1200);
    expect(progress.get()).toBe(1);
    expect(flightStore.get()?.phase).toBe('open');
  });

  it('is taken where it is by a finger that rests on it for 160 ms, and goes on when that is let go', async () => {
    const waits: [number, () => void][] = [];
    let ends: () => void = () => undefined;
    jest.spyOn(Reanimated, 'withTiming').mockImplementation(((to: number, _config?: object, done?: (finished: boolean) => void) => ((ends = () => done?.(true)), to)) as never);
    jest.spyOn(Reanimated, 'withDelay').mockImplementation(((ms: number, to: number) => (waits.push([ms, ends]), to)) as never);
    await opening(120);
    down(200, 400);
    expect(held.get()).toBe(false);
    expect(waits.map(([ms]) => ms)).toEqual([160]);
    await act(async () => waits[0]![1]());
    expect(held.get()).toBe(true);
    const at = progress.get();
    await pass(1000);
    expect(progress.get()).toBe(at);
    up();
    await pass(1300);
    expect(flightStore.get()?.phase).toBe('open');
  });

  it('turns round for a tap where Back will stand', async () => {
    await opening(150);
    down(back.x + 20, back.y + 20);
    up();
    expect(goal.get()).toBe(0);
    await pass(1500);
    expect(flightStore.get()).toBeNull();
    expect(progress.get()).toBe(0);
  });

  it('goes in again for a tap in its window as it closes, and not for one on the wall', async () => {
    await opening(100);
    down(back.x + 20, back.y + 20);
    up();
    await pass(60);
    down(3, size.height - 3);
    up();
    expect(goal.get()).toBe(0);
    // Later in the closing, on purpose; not home yet.
    await act(async () => turnFlight(1));
    await pass(1200);
    await act(async () => turnFlight(0));
    await pass(360);
    expect(flightStore.get()?.phase).toBe('back');
    down(size.width / 2, 330);
    up();
    expect(goal.get()).toBe(1);
  });

  it('is not turned round by the second press of a double one on Back, which lands in the still large window', async () => {
    await opening(1300);
    for (const after of [80, 180, 300]) {
      await act(async () => {
        closedFrom({ height: 48, width: 48, x: back.x + 8, y: back.y + 8 });
        turnFlight(0);
      });
      await pass(after);
      down(back.x + 30, back.y + 30);
      up();
      expect(goal.get()).toBe(0);
      await act(async () => turnFlight(1));
      await pass(1300);
    }
  });

  it('is caught half way by a finger that pulls, goes with it, and ends where it was pulled to', async () => {
    await opening(150);
    down(200, 400);
    move(405);
    expect(held.get()).toBe(false);
    move(420);
    expect(held.get()).toBe(true);
    const from = progress.get();
    move(420 + TRAVEL / 10);
    expect(progress.get()).toBeCloseTo(from - 0.1, 5);
    // Held still, it waits.
    await pass(500);
    expect(progress.get()).toBeCloseTo(from - 0.1, 5);
    up();
    expect(goal.get()).toBe(0);
    await pass(1200);
    expect(progress.get()).toBe(0);
  });

  it('goes on in when it is caught and pushed up, or when the phone takes the touch away', async () => {
    await opening(120);
    down(200, 400);
    move(380);
    up();
    expect(goal.get()).toBe(1);
    down(200, 400);
    move(380);
    on('onFinalize')({});
    expect(held.get()).toBe(false);
    await pass(1200);
    expect(flightStore.get()?.phase).toBe('open');
  });

  it('arrives at once when the app is sent away', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    await opening(120);
    expect(progress.get()).toBeLessThan(1);
    await act(async () => listen.mock.calls[0]![1]('background'));
    expect(progress.get()).toBe(1);
    expect(flightStore.get()?.phase).toBe('open');
  });

  it('goes when the screen changes size, as the seat is no longer where it was', async () => {
    await opening(120);
    try {
      await act(async () => Dimensions.set({ screen: { ...size, height: size.width, width: size.height }, window: { ...size, height: size.width, width: size.height } }));
      expect(flightStore.get()).toBeNull();
    } finally {
      await act(async () => Dimensions.set({ screen: size, window: size }));
    }
  });

  it('gives the page over once it is drawn, waits a moment for one that is not, and never holds it back for good', async () => {
    let react = () => undefined as void;
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, run) => {
      let before: unknown = null;
      react = () => {
        const now = prepare();
        run(now, before as typeof now | null);
        before = now;
      };
    });
    const later = jest.spyOn(Reanimated, 'withDelay');
    await opening(0);
    react();
    expect(flightMotion.uncovered.get()).toBe(0);
    await pass(1200);
    react();
    // Arrived, the page not drawn: it comes up after a wait all the same.
    expect(later).toHaveBeenLastCalledWith(400, expect.anything());
    flightMotion.uncovered.set(0);
    flightMotion.laidOut.set(true);
    flightMotion.heroDrawn.set(true);
    react();
    expect(flightMotion.uncovered.get()).toBe(1);
  });

  it('takes no touch once the page is up', async () => {
    await opening(1300);
    await screen.rerender(themed(<FlightOverlay />));
    const pad = StyleSheet.flatten(screen.getByTestId('flight-touch', { includeHiddenElements: true }).props.style) as { transform: { translateX: number }[] };
    expect(pad.transform[0]!.translateX).toBeGreaterThan(size.width);
  });
});
