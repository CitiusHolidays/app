import { render, screen } from '@testing-library/react-native';
import { GestureStateManager } from 'react-native-gesture-handler';
import { Dimensions, Platform, StyleSheet, View } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';
import { haptic } from '@citius/ui/src/haptics';

import { clearFlight, flightMotion } from '@/components/journeys/flight';
import { LETS_GO_AT, TRAVEL } from '@/components/journeys/flight-pull';

import { DragBack } from './drag-back';
import { follow, LET_GO, pageTransform, slopFor, unfollow } from './drag-back-motion';

type Handler = (event: Record<string, unknown>) => void;
const gesture: { config: Record<string, unknown> } = { config: {} };

jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: jest.fn(), fail: jest.fn() },
  useNativeGesture: () => ({}),
  usePanGesture: (config: Record<string, unknown>) => {
    gesture.config = config;
    return {};
  },
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));

type Animate = (to: number, config?: object, done?: (finished: boolean) => void) => number;
const reanimated = jest.requireMock('react-native-reanimated') as { useReducedMotion: () => boolean; withSpring: Animate; withTiming: Animate };
/** An animation that records how it was asked to run and finishes at once. */
const finishing = () => jest.fn<number, Parameters<Animate>>((to, _config, done) => (done?.(true), to));
const scrollY = { get: () => 0, set: () => undefined } as never;

let drawn: (() => React.ReactElement) | null = null;

async function page({ flown = false, onRelease = jest.fn() }: { flown?: boolean; onRelease?: jest.Mock } = {}) {
  drawn = () => (
    <ThemeProvider theme={customerTheme}>
      <DragBack flown={flown} onRelease={onRelease} scrollY={scrollY}>
        <View testID="trip" />
      </DragBack>
    </ThemeProvider>
  );
  await render(drawn());
  return StyleSheet.flatten(screen.getByTestId('trip').parent?.props.style) as { borderRadius?: number; opacity?: number; overflow?: string };
}

/** The page's style as it draws now (the stand-in Reanimated works its styles out as it renders). */
async function pageStyle() {
  await screen.rerender(drawn!());
  return StyleSheet.flatten(screen.getByTestId('trip').parent?.props.style) as { opacity?: number; transform?: object[] };
}

const on = (name: string) => gesture.config[name] as Handler;


/**
 * A finger down at y 300, past the slop and on down by `moves` (distance from where it came down,
 * velocity). The pan's own translation restarts at activation, 6 to 12 points short: the page
 * follows the finger, so the test sends a translation that is short by the slop.
 */
function drag(moves: [number, number][]) {
  on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
  on('onActivate')({});
  for (const [moved, velocityY] of moves) on('onUpdate')({ absoluteY: 300 + moved, translationY: moved - 12, velocityY });
}

describe('the trip page that drags back into its card', () => {
  const real = { ...reanimated };
  const os = Platform.OS;
  afterEach(() => {
    clearFlight();
    Object.assign(reanimated, real);
    Platform.OS = os;
    jest.mocked(haptic).mockClear();
  });

  it('sits square to the screen at rest, clipped so its corners can round once it is pulled', async () => {
    expect(await page()).toMatchObject({ borderRadius: 0, opacity: 1, overflow: 'hidden' });
  });

  it('ticks once each time the drag crosses the line, never while it stays past, never on release', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([
      [60, 0],
      [LET_GO + 4, 0],
      [LET_GO + 30, 0],
      [LET_GO - 2, 0],
      [60, 0],
      [LET_GO + 10, 0],
    ]);
    expect(jest.mocked(haptic).mock.calls).toEqual([['selection'], ['selection']]);
    on('onDeactivate')({ velocityY: 0 });
    expect(haptic).toHaveBeenCalledTimes(2);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('measures the drag from where the finger came down, so a finger just past the line sends it home', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    // The pan's translation reads 7 points short of the line here; the finger is 5 past it.
    drag([[LET_GO + 5, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('keeps the page when pushed back up past the start once it has it (the rubber band), and only then', async () => {
    await page();
    const move = (absoluteX: number, absoluteY: number) => on('onTouchesMove')({ changedTouches: [{ absoluteX, absoluteY }], handlerTag: 1 });
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
    move(200, 280);
    expect(GestureStateManager.fail).toHaveBeenCalledTimes(1);
    jest.mocked(GestureStateManager.fail).mockClear();
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
    move(200, 330);
    on('onActivate')({});
    move(200, 150);
    move(320, 160);
    expect(GestureStateManager.fail).not.toHaveBeenCalled();
  });

  it('springs back without a haptic when let go short of the line', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[60, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
  });

  it('still drags back under reduced motion, the page fading out over 150, then going (Android)', async () => {
    reanimated.useReducedMotion = () => true;
    Platform.OS = 'android';
    const fade = finishing();
    reanimated.withTiming = fade;
    const onRelease = jest.fn();
    await page({ onRelease });
    expect(gesture.config.enabled).not.toBe(false);
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    // A fade Reanimated would otherwise skip under reduced motion, leaving a cut (G1, T-3 reduced).
    expect(fade).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 150, reduceMotion: 'never' }), expect.any(Function));
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('leaves at once under reduced motion on iOS, the route’s own fade carrying it, as Journeys is drawn only once the pop starts', async () => {
    reanimated.useReducedMotion = () => true;
    const fade = finishing();
    reanimated.withTiming = fade;
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(fade).not.toHaveBeenCalledWith(1, expect.anything(), expect.anything());
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('settles home under reduced motion when let go short: no overshoot, no fling, never a one-frame snap', async () => {
    reanimated.useReducedMotion = () => true;
    const spring = finishing();
    reanimated.withSpring = spring;
    await page();
    drag([[60, 0]]);
    on('onDeactivate')({ velocityY: -400 });
    expect(spring).toHaveBeenCalledWith(0, expect.objectContaining({ dampingRatio: 1, overshootClamping: true, reduceMotion: 'never' }), expect.any(Function));
    expect(spring.mock.calls[0]?.[1]).not.toHaveProperty('velocity');
  });

  it('springs home with the finger’s speed when let go short with motion on', async () => {
    const spring = finishing();
    reanimated.withSpring = spring;
    await page();
    drag([[60, 0]]);
    on('onDeactivate')({ velocityY: -300 });
    expect(spring).toHaveBeenCalledWith(0, expect.objectContaining({ velocity: -300 }), expect.any(Function));
  });

  it('catches the page where it is when grabbed again on its way back, and carries on from there', async () => {
    // The spring home is under way: the page is still 60 down when the finger comes down on it again.
    reanimated.withSpring = jest.fn<number, Parameters<Animate>>(() => 60);
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[100, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    jest.mocked(GestureStateManager.activate).mockClear();

    on('onTouchesDown')({ changedTouches: [{ absoluteX: 180, absoluteY: 520 }], handlerTag: 1, numberOfTouches: 1 });
    // A moving page is caught as the finger lands, with no slop to pull through first.
    expect(GestureStateManager.activate).toHaveBeenCalledWith(1);
    on('onActivate')({});
    // 90 further down from 60 is past the line: one tick as it crosses, and home on release.
    on('onUpdate')({ absoluteY: 520 + 90, translationY: 90, velocityY: 0 });
    expect(haptic).toHaveBeenCalledTimes(1);
    // Still shrunk around the point first grabbed (y 300).
    const { scale, translateY } = pageTransform(150, 300, Dimensions.get('window').height);
    expect((await pageStyle()).transform).toEqual([{ translateY }, { scale }]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('catches a page that sprang back past its start where it is, still under the rubber band', async () => {
    const window = Dimensions.get('window');
    reanimated.withSpring = jest.fn<number, Parameters<Animate>>(() => -20);
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[100, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 180, absoluteY: 400 }], handlerTag: 1, numberOfTouches: 1 });
    on('onActivate')({});
    // The finger carries on from where the page's -20 puts it under the band, 200 further down.
    on('onUpdate')({ absoluteY: 600, translationY: 200, velocityY: 0 });
    const at = follow(unfollow(-20, window.height) + 200, window.height);
    expect(at).toBeGreaterThan(LET_GO);
    const { scale, translateY } = pageTransform(at, 300, window.height);
    expect((await pageStyle()).transform).toEqual([{ translateY: expect.closeTo(translateY, 6) }, { scale: expect.closeTo(scale, 6) }]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('lets a page on its way out go: a touch or a second pull as it leaves never takes it, moves it or closes twice', async () => {
    reanimated.useReducedMotion = () => true;
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
    jest.mocked(GestureStateManager.activate).mockClear();
    jest.mocked(GestureStateManager.fail).mockClear();

    on('onTouchesDown')({ changedTouches: [{ absoluteX: 180, absoluteY: 500 }], handlerTag: 1, numberOfTouches: 1 });
    expect(GestureStateManager.fail).toHaveBeenCalledWith(1);
    on('onTouchesMove')({ changedTouches: [{ absoluteX: 180, absoluteY: 600 }], handlerTag: 1, numberOfTouches: 1 });
    expect(GestureStateManager.activate).not.toHaveBeenCalled();
    // Even if the pan does get through, the page has been released once and is not released again.
    on('onActivate')({});
    on('onUpdate')({ absoluteY: 700, translationY: 200, velocityY: 0 });
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('ticks as the page reaches the line, not as a brisk pull begins, so a pull eased to a stop short of it springs back untold', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    // An ordinary pull: 13 in at 400 pt/s (its projection is past the line), easing to a stop at 100.
    drag([
      [13, 400],
      [60, 300],
      [100, 0],
    ]);
    expect(haptic).not.toHaveBeenCalled();
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).not.toHaveBeenCalled();

    // On to the line this time: the tick, and letting go a little back from it still sends it home.
    drag([
      [13, 400],
      [100, 300],
      [LET_GO + 5, 100],
      [LET_GO - 10, 0],
    ]);
    expect(haptic).toHaveBeenCalledTimes(1);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('sends a flick home before the page reaches the line, without a tick (none on release)', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([
      [20, 300],
      [40, 2400],
      [70, 60],
      [100, 2000],
    ]);
    on('onDeactivate')({ velocityY: 2000 });
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(haptic).not.toHaveBeenCalled();
  });
});

describe('a trip that came through its window, pulled down', () => {
  const SLOP = slopFor(Platform.OS);
  const { flying, goal, held, progress } = flightMotion;
  beforeEach(() => {
    jest.useFakeTimers();
    flying.set(1);
    for (const value of [goal, progress]) value.set(1);
  });
  afterEach(() => {
    clearFlight();
    jest.mocked(haptic).mockClear();
    jest.useRealTimers();
  });
  /** A finger down at 300, past the slop, and on down by this many points of the move. */
  const pull = (points: number[]) => {
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
    on('onActivate')({});
    for (const down of points) on('onUpdate')({ absoluteY: 300 + SLOP + down });
  };

  it('moves the window with the finger, from where it took hold, and leaves the page standing', async () => {
    await page({ flown: true });
    pull([0]);
    expect(progress.get()).toBe(1);
    expect(held.get()).toBe(true);
    on('onUpdate')({ absoluteY: 300 + SLOP + TRAVEL / 2 });
    expect(progress.get()).toBeCloseTo(0.5, 9);
    expect((await pageStyle()).transform).toEqual([{ translateY: 0 }, { scale: 1 }]);
  });

  it('ticks once at the line, and goes to its seat when let go past it, without closing the page itself', async () => {
    const onRelease = jest.fn();
    await page({ flown: true, onRelease });
    pull([20, 60, 90]);
    expect(jest.mocked(haptic).mock.calls).toEqual([['selection']]);
    on('onDeactivate')({ velocityY: 0 });
    expect(goal.get()).toBe(0);
    jest.advanceTimersByTime(1200);
    expect(progress.get()).toBe(0);
    expect(onRelease).not.toHaveBeenCalled();
  });

  it('opens again when let go short of the line, untold', async () => {
    await page({ flown: true });
    pull([(1 - LETS_GO_AT) * TRAVEL - 4]);
    on('onDeactivate')({ velocityY: 0 });
    expect(goal.get()).toBe(1);
    jest.advanceTimersByTime(1200);
    expect(progress.get()).toBe(1);
    expect(haptic).not.toHaveBeenCalled();
  });

  it('can be pushed all the way back up, and thrown home from short of the line', async () => {
    await page({ flown: true });
    pull([200, -50]);
    expect(progress.get()).toBe(1);
    on('onDeactivate')({ velocityY: 0 });
    expect(goal.get()).toBe(1);
    pull([30]);
    on('onDeactivate')({ velocityY: 1500 });
    expect(goal.get()).toBe(0);
  });

  it.each([['android', 0], ['ios', 1]] as const)('while the layer covers it, once it has been drawn, is drawn on %s at %i', async (system, opacity) => {
    const own = Platform.OS;
    Platform.OS = system;
    try {
      progress.set(0.5);
      flightMotion.wall.set(1);
      await page({ flown: true });
      // Not drawn yet: it has to be, before it can be left out.
      expect((await pageStyle()).opacity).toBe(1);
      flightMotion.laidOut.set(true);
      flightMotion.heroDrawn.set(true);
      expect((await pageStyle()).opacity).toBe(opacity);
      progress.set(1);
      expect((await pageStyle()).opacity).toBe(1);
    } finally {
      Platform.OS = own;
    }
  });

  it.each([['android', 0], ['ios', 0.001]] as const)('is out of sight on %s while Journeys is still seen through the wall that comes in over it', async (system, opacity) => {
    const own = Platform.OS;
    Platform.OS = system;
    try {
      // As it is first drawn: the push is in the tap, before the UI thread has heard of the opening.
      for (const value of [goal, progress, flightMotion.wall]) value.set(0);
      await page({ flown: true });
      expect((await pageStyle()).opacity).toBe(opacity);
      goal.set(1);
      progress.set(0.12);
      flightMotion.wall.set(0.9);
      expect((await pageStyle()).opacity).toBe(opacity);
      flightMotion.wall.set(1);
      expect((await pageStyle()).opacity).toBe(1);
    } finally {
      Platform.OS = own;
    }
  });

  it('goes on home, whatever the pull, once Back has sent it there', async () => {
    for (const [moves, velocityY] of [[[60, 10], 0], [[60, 58], -1500], [[20], 0], [[90], 0]] as const) {
      // Nothing left of the pull before.
      clearFlight();
      flying.set(1);
      progress.set(1);
      await page({ flown: true });
      goal.set(0);
      progress.set(0.96);
      pull([...moves]);
      expect(progress.get()).toBeLessThanOrEqual(0.96);
      on('onDeactivate')({ velocityY });
      expect(goal.get()).toBe(0);
      const from = progress.get();
      jest.advanceTimersByTime(40);
      expect(progress.get()).toBeLessThan(from);
      jest.advanceTimersByTime(1200);
      expect(progress.get()).toBe(0);
      await screen.unmount();
    }
  });

  it('lets go of the trip by itself when a pull turns up again after Back, but not in a pull of the open trip', async () => {
    for (const [end, stays] of [[0, false], [1, true]] as const) {
      clearFlight();
      flying.set(1);
      progress.set(0.96);
      goal.set(end);
      await page({ flown: true });
      pull([60, 57]);
      expect(held.get()).toBe(true);
      on('onUpdate')({ absoluteY: 300 + SLOP + 50 });
      expect(held.get()).toBe(stays);
      expect(goal.get()).toBe(end);
      await screen.unmount();
    }
  });

  it('has nothing to move once the flight is put away under it, as when the window changes size', async () => {
    await page({ flown: true });
    pull([90]);
    clearFlight();
    on('onUpdate')({ absoluteY: 300 + SLOP + 160 });
    expect(progress.get()).toBe(0);
    on('onDeactivate')({ velocityY: 0 });
    jest.advanceTimersByTime(1200);
    expect(progress.get()).toBe(0);
    expect(held.get()).toBe(false);
  });
});
