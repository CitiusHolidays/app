import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router, useFocusEffect } from 'expo-router';
import { Dimensions, Platform, StyleSheet } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';
import { prefetchCover } from '@/features/trips/prefetch-cover';
import { picturesDrawn } from '@/test/flight';
import { clearFlight, DRAWN_WAIT_MS, flightMotion, flightStore, layerGone, pageGone, pageHere, turnFlight } from '@/components/journeys/flight';
import { windowSizes } from '@/components/journeys/sizes';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true],
}));
let mockSeed = 'trips';
jest.mock('@/specimens/use-specimen', () => ({
  ...jest.requireActual('@/specimens/use-specimen'),
  useSeed: () => mockSeed,
}));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ CoverScrim: () => null, DestinationCover: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false }) }));
jest.mock('@/features/trips/use-trips', () => ({
  useTrip: () => ({ data: undefined, savedAt: null, status: 'loading' }),
  useTrips: () => ({ data: [], savedAt: null, status: 'live' }),
}));
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 11, 7).getTime() }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));

const withTheme = (node: React.ReactElement) => render(<ThemeProvider theme={customerTheme}>{node}</ThemeProvider>);

const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown; useReducedMotion: () => boolean }>('react-native-reanimated');
const pushed = () => jest.mocked(router.push).mock.calls.map(([to]) => to);
const trip = (id: string) => ({ params: { id }, pathname: '/trip/[id]' });
const artArrives = async () => {
  for (const picture of screen.getAllByTestId('window-large', { includeHiddenElements: true })) await fireEvent(picture, 'display');
};

describe('opening a trip from Journeys', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 7, 9, 41) });
    jest.mocked(router.push).mockClear();
    clearFlight();
    mockSeed = 'trips';
    nativeMethods.measureInWindow.mockImplementation((done: (...sides: number[]) => void) => done(40, 90, 100, 200));
  });
  afterEach(async () => {
    await act(async () => clearFlight());
    jest.restoreAllMocks();
    nativeMethods.measureInWindow.mockReset();
    jest.useRealTimers();
  });

  it('pushes a past trip from its row', async () => {
    await withTheme(<Journeys />);
    await fireEvent.press(screen.getByRole('button', { name: /^Bali/ }));
    expect(pushed()).toEqual([trip('seed-bali')]);
    expect(flightStore.get()).toBeNull();
  });

  it('says all of a past trip on its row', async () => {
    await withTheme(<Journeys />);
    expect(screen.getByRole('button', { name: 'Bali, 20 to 24 July 2026, completed, Rao family · Bali, You: Asha Rao, With 1 child, Group B02' })).toBeOnTheScreen();
  });

  it('never breaks a one-word name, in a window or a row: it shrinks to its line', async () => {
    await withTheme(<Journeys />);
    for (const name of ['Kashmir', 'Bali']) expect(screen.getAllByText(name, { includeHiddenElements: true })[0]!.props).toMatchObject({ adjustsFontSizeToFit: true, numberOfLines: 1 });
  });

  it('goes through the window that was tapped, from the middle of its glass, with the page pushed under it', async () => {
    await withTheme(<Journeys />);
    await artArrives();
    await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
    expect(flightStore.get()).toMatchObject({ course: { centre: { x: 90, y: 190 } }, tripId: 'seed-kashmir', up: 0.95 });
    await act(async () => picturesDrawn());
    expect(pushed()).toEqual([trip('seed-kashmir')]);
    expect(flightMotion.shown.get()).toBe(1);
  });

  it('is left out of the drawing while the layer has the screen, and drawn again on the way home', async () => {
    const view = await withTheme(<Journeys />);
    const drawn = async () => {
      await view.rerender(<ThemeProvider theme={customerTheme}><Journeys /></ThemeProvider>);
      return StyleSheet.flatten(screen.getByTestId('journeys', { includeHiddenElements: true }).props.style).opacity;
    };
    expect(await drawn()).toBe(1);
    await artArrives();
    await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
    await act(async () => picturesDrawn());
    await act(async () => jest.advanceTimersByTime(300));
    expect(await drawn()).toBe(0);
    await act(async () => turnFlight(0));
    await act(async () => jest.advanceTimersByTime(450));
    expect(flightStore.get()?.phase).toBe('landing');
    expect(await drawn()).toBe(1);
  });

  describe('from the small name of the next trip', () => {
    const own = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
    const phone = { fontScale: 1, height: 874, scale: 3, width: 402 };
    beforeAll(() => Dimensions.set({ screen: phone, window: phone }));
    afterAll(() => Dimensions.set(own));
    /** Its own small name, not the large one under its window. */
    const smallName = () => screen.getAllByText('Japan: Tokyo and Kyoto', { includeHiddenElements: true }).at(-1)!;

    /** Opens the next trip and goes back, and says what the flight was at each step. */
    const thereAndBack = async (target: () => ReturnType<typeof smallName>) => {
      const steps: unknown[] = [];
      const view = await withTheme(<Journeys />);
      await artArrives();
      await act(async () => fireEvent(target(), 'pressIn'));
      steps.push(flightStore.get());
      await act(async () => fireEvent.press(target()));
      steps.push(flightStore.get());
      await act(async () => picturesDrawn());
      steps.push(pushed(), flightMotion.shown.get());
      await act(async () => pageHere('seed-japan'));
      await act(async () => jest.advanceTimersByTime(700));
      steps.push(flightStore.get());
      await act(async () => turnFlight(0));
      await act(async () => jest.advanceTimersByTime(450));
      steps.push(flightStore.get()?.phase);
      await act(async () => pageGone('seed-japan'));
      await act(async () => jest.advanceTimersByTime(700));
      steps.push(flightStore.get());
      await view.unmount();
      await act(async () => clearFlight());
      jest.mocked(router.push).mockClear();
      jest.setSystemTime(new Date(2026, 11, 7, 9, 41));
      return steps;
    };

    it('is the same flight as from its window, and the same way back', async () => {
      const byWindow = () => screen.getByTestId('window-seed-japan');
      // The layer knows its pictures from the first flight on, so the two compared both come after one.
      await thereAndBack(byWindow);
      const byName = await thereAndBack(smallName);
      expect(byName[1]).toMatchObject({ course: { centre: { x: 90, y: 190 } }, tripId: 'seed-japan' });
      expect(byName[2]).toEqual([trip('seed-japan')]);
      expect(byName).toEqual(await thereAndBack(byWindow));
    });

    it('pushes the trip under reduced motion, with no flight', async () => {
      jest.spyOn(reanimated, 'useReducedMotion').mockReturnValue(true);
      await withTheme(<Journeys />);
      await artArrives();
      await fireEvent.press(smallName());
      expect(pushed()).toEqual([trip('seed-japan')]);
      expect(flightStore.get()).toBeNull();
    });
  });

  it.each([['android', 0], ['ios', 1]] as const)('does not decode the header’s photo for nothing as a window is pressed (%s: %i)', async (system, times) => {
    const own = Platform.OS;
    Platform.OS = system;
    try {
      await withTheme(<Journeys />);
      await artArrives();
      jest.mocked(prefetchCover).mockClear();
      await act(async () => fireEvent(screen.getByTestId('window-seed-kashmir'), 'pressIn'));
      expect(prefetchCover).toHaveBeenCalledTimes(times);
      // A row has no photo of its own for the page to hold meanwhile.
      await act(async () => fireEvent(screen.getByRole('button', { name: /^Bali/ }), 'pressIn'));
      expect(prefetchCover).toHaveBeenCalledTimes(times + 1);
    } finally {
      Platform.OS = own;
    }
  });

  it('opens one trip for a window tapped twice, and leaves a row tapped on the way alone', async () => {
    await withTheme(<Journeys />);
    await artArrives();
    const window = screen.getByTestId('window-seed-kashmir');
    await act(async () => fireEvent.press(window));
    await act(async () => picturesDrawn());
    await act(async () => fireEvent.press(window));
    await act(async () => jest.advanceTimersByTime(700));
    await fireEvent.press(screen.getByRole('button', { name: /^Bali/ }));
    await act(async () => fireEvent.press(window));
    expect(pushed()).toEqual([trip('seed-kashmir')]);
  });

  describe('half a second after Back', () => {
    /** Kashmir opened and closed again, its page as the router has it. */
    const closing = async (ms: number) => {
      await withTheme(<Journeys />);
      await artArrives();
      await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
      await act(async () => picturesDrawn());
      await act(async () => pageHere('seed-kashmir'));
      // Turned round as it opens: soon enough that a second tap could be taken for a double one.
      await act(async () => jest.advanceTimersByTime(60));
      await act(async () => turnFlight(0));
      for (let part = 0; part < ms; part += 20) {
        await act(async () => jest.advanceTimersByTime(20));
        if (flightStore.get()?.phase === 'landing') await act(async () => pageGone('seed-kashmir'));
      }
      expect(flightMotion.away.get()).toBe(true);
      jest.mocked(router.push).mockClear();
    };

    it('takes a tap on a row, once, and makes way for it', async () => {
      await closing(440);
      const row = screen.getByRole('button', { name: /^Bali/ });
      await fireEvent.press(row);
      await fireEvent.press(row);
      expect(pushed()).toEqual([trip('seed-bali')]);
      await act(async () => jest.advanceTimersByTime(150));
      expect(flightMotion.shown.get()).toBe(0);
      await act(async () => jest.advanceTimersByTime(700));
      expect(flightStore.get()).toBeNull();
    });

    it('takes a tap on the same window', async () => {
      await closing(440);
      await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
      expect(pushed()).toEqual([trip('seed-kashmir')]);
      expect(flightStore.get()?.phase).toBe('out');
    });

    it('makes way for another tab, or a page opened over Journeys, as soon as Journeys is left', async () => {
      await closing(440);
      // Everything on Journeys that listens for it being left, as the router tells it.
      const left = jest.mocked(useFocusEffect).mock.calls.map(([focused]) => focused());
      await act(async () => left.forEach((leave) => typeof leave === 'function' && leave()));
      await act(async () => jest.advanceTimersByTime(150));
      expect(flightMotion.shown.get()).toBe(0);
      await act(async () => jest.advanceTimersByTime(700));
      expect(flightStore.get()).toBeNull();
    });

    it('takes a tap on another window', async () => {
      await closing(440);
      await act(async () => fireEvent.press(screen.getByTestId('window-seed-japan')));
      await act(async () => jest.advanceTimersByTime(500));
      expect(pushed()).toEqual([trip('seed-japan')]);
    });

    describe('and Journeys is moved by a finger', () => {
      beforeEach(() => {
        jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent));
      });
      const slide = (x: number) => fireEvent.scroll(screen.getByTestId('rail-list'), { nativeEvent: { contentOffset: { x, y: 0 } } });
      // It reaches the page's own list, which the words are in.
      const roll = (y: number) => fireEvent.scroll(screen.getByText('Past journeys'), { nativeEvent: { contentOffset: { x: 0, y } } });
      const seat = () => flightStore.get()?.course.centre;
      /** Where the last window to set off stood. */
      let from: { x: number; y: number } | undefined;
      let stop = () => {};
      beforeEach(() => {
        from = undefined;
        stop = flightStore.subscribe(() => {
          if (flightStore.get()?.phase !== 'landing') from = seat() ?? from;
        });
      });
      afterEach(() => stop());
      const pitch = () => {
        const { height, width } = Dimensions.get('window');
        return windowSizes({ height, large: true, width }).pitch;
      };

      it.each([
        ['the row', () => slide(6)],
        ['the page, up', () => roll(6)],
        ['the page, down', () => roll(-6)],
      ])('has the layer gone with the first of the movement: %s', async (_what, move) => {
        await closing(440);
        expect(flightMotion.shown.get()).toBe(1);
        const at = flightMotion.progress.get();
        await act(async () => move());
        expect(flightMotion.shown.get()).toBe(0);
        expect(flightMotion.wall.get()).toBe(0);
        // Journeys goes on to its place from where it is: nothing of it jumps.
        expect(flightMotion.progress.get()).toBe(at);
        expect(flightMotion.away.get()).toBe(true);
        await act(async () => jest.advanceTimersByTime(700));
        expect(flightStore.get()).toBeNull();
      });

      it('leaves the layer to its end while nothing moves', async () => {
        await closing(440);
        await act(async () => slide(0));
        await act(async () => roll(0));
        expect(flightMotion.shown.get()).toBe(1);
      });

      it.each([
        ['the next window', 'seed-japan', 1],
        ['its own window', 'seed-kashmir', 0],
      ])('sets off from where the tapped window stands now: %s', async (_what, id, place) => {
        await closing(440);
        const { x, y } = seat()!;
        await act(async () => slide(30));
        await act(async () => slide(50));
        await act(async () => roll(12));
        await act(async () => fireEvent.press(screen.getByTestId(`window-${id}`)));
        await act(async () => jest.advanceTimersByTime(500));
        expect(pushed()).toEqual([trip(id)]);
        expect(from).toEqual({ x: x + place * pitch() - 50, y: y - 12 });
      });

      it('sets off from there also when the window was tapped before the row moved', async () => {
        await closing(440);
        const { x, y } = seat()!;
        await act(async () => fireEvent.press(screen.getByTestId('window-seed-japan')));
        await act(async () => slide(20));
        await act(async () => jest.advanceTimersByTime(500));
        expect(pushed()).toEqual([trip('seed-japan')]);
        expect(from).toEqual({ x: x + pitch() - 20, y });
      });

    });
  });

  it('waits for pictures once in all: what the window’s own have taken comes off the layer’s', async () => {
    layerGone();
    await withTheme(<Journeys />);
    // None of either ever comes.
    await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS - 1));
    expect(pushed()).toEqual([]);
    await act(async () => jest.advanceTimersByTime(20));
    expect(pushed()).toEqual([trip('seed-kashmir')]);
  });

  it('counts from the tap also when the window’s own pictures come late and the layer’s do not', async () => {
    layerGone();
    await withTheme(<Journeys />);
    await act(async () => fireEvent.press(screen.getByTestId('window-seed-kashmir')));
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS - 60));
    await artArrives();
    expect(flightStore.get()?.phase).toBe('waiting');
    await act(async () => jest.advanceTimersByTime(80));
    expect(pushed()).toEqual([trip('seed-kashmir')]);
  });

  it('lets a row open after a window was pressed and let go of', async () => {
    await withTheme(<Journeys />);
    await artArrives();
    await act(async () => fireEvent(screen.getByTestId('window-seed-kashmir'), 'pressIn'));
    expect(flightStore.get()?.phase).toBe('ready');
    await fireEvent.press(screen.getByRole('button', { name: /^Bali/ }));
    expect(pushed()).toEqual([trip('seed-bali')]);
  });

  it('pushes the trip from its window under reduced motion, with no flight', async () => {
    jest.spyOn(reanimated, 'useReducedMotion').mockReturnValue(true);
    await withTheme(<Journeys />);
    await artArrives();
    await fireEvent.press(screen.getByTestId('window-seed-kashmir'));
    expect(pushed()).toEqual([trip('seed-kashmir')]);
    expect(flightStore.get()).toBeNull();
  });

  it('opens one trip for two quick taps anywhere, and takes a later one', async () => {
    await withTheme(<Journeys />);
    const row = screen.getByRole('button', { name: /^Bali/ });
    await fireEvent.press(row);
    await fireEvent.press(row);
    expect(pushed()).toEqual([trip('seed-bali')]);
    await act(async () => jest.advanceTimersByTime(700));
    await fireEvent.press(row);
    expect(pushed()).toHaveLength(2);
  });

  it('leaves a row alone while a tapped window is still being drawn', async () => {
    jest.spyOn(reanimated, 'useReducedMotion').mockReturnValue(true);
    await withTheme(<Journeys />);
    await fireEvent.press(screen.getByTestId('window-seed-kashmir'));
    await fireEvent.press(screen.getByRole('button', { name: /^Bali/ }));
    await artArrives();
    expect(pushed()).toEqual([trip('seed-kashmir')]);
  });

  it('shows the offline seed saved this morning, in place of the date', async () => {
    mockSeed = 'offline';
    await withTheme(<Journeys />);
    expect(screen.getByText(/^Offline\. Saved today at 0?7:12/)).toBeOnTheScreen();
    expect(screen.queryByText('Monday, 7 December')).toBeNull();
  });
});
