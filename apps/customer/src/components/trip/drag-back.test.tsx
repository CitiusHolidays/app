import { act, render, screen } from '@testing-library/react-native';
import { GestureStateManager } from 'react-native-gesture-handler';
import { Dimensions, Platform, StyleSheet, View } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';
import { haptic } from '@citius/ui/src/haptics';

import { flightMotion } from '@/components/journeys/flight';

import { DragBack } from './drag-back';
import { follow, heroRectAt, LET_GO, unfollow } from './drag-back-motion';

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

async function page({ onRelease = jest.fn(), revealOnLanding }: { onRelease?: jest.Mock; revealOnLanding?: boolean } = {}) {
  drawn = () => (
    <ThemeProvider theme={customerTheme}>
      <DragBack flying heroHeight={600} onRelease={onRelease} revealOnLanding={revealOnLanding} scrollY={scrollY}>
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
  return StyleSheet.flatten(screen.getByTestId('trip').parent?.props.style) as { opacity?: number };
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
    flightMotion.progress.set(0);
    flightMotion.popping.set(false);
    Object.assign(reanimated, real);
    Platform.OS = os;
    jest.mocked(haptic).mockClear();
  });

  it('sits square to the screen at rest, clipped so its corners can round once it is pulled', async () => {
    flightMotion.progress.set(1);
    expect(await page()).toMatchObject({ borderRadius: 0, opacity: 1, overflow: 'hidden' });
  });

  it('stays unseen while the photo is still flying in, when it is to come up as the photo lands', async () => {
    flightMotion.progress.set(0.6);
    expect((await page({ revealOnLanding: true })).opacity).toBe(0);
  });

  it('shows at once when it is not waiting for a landing (iOS, a pushed trip)', async () => {
    flightMotion.progress.set(0.6);
    expect((await page({ revealOnLanding: false })).opacity).toBe(1);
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

  it('still drags back under reduced motion, the page fading out over 150 rather than flying home, then going (Android)', async () => {
    reanimated.useReducedMotion = () => true;
    Platform.OS = 'android';
    const fade = finishing();
    reanimated.withTiming = fade;
    const onRelease = jest.fn();
    await page({ onRelease });
    expect(gesture.config.enabled).not.toBe(false);
    flightMotion.shown.set(0);
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    // A fade Reanimated would otherwise skip under reduced motion, leaving a cut (G1, T-3 reduced).
    expect(fade).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 150, reduceMotion: 'never' }), expect.any(Function));
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(flightMotion.shown.get()).toBe(0);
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
    // No photo flies home into its card: the page simply goes.
    expect(flightMotion.shown.get()).toBe(0);
    expect(flightMotion.homeward.get()).toBe(false);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('on iOS keeps a page let go to fly home where it was let go until the pop starts, so the screen is never blank, then lets it go', async () => {
    const onRelease = jest.fn();
    await page({ onRelease });
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
    // The photo's copy is put where the page was let go, already on its way home...
    expect(flightMotion.shown.get()).toBe(1);
    expect(flightMotion.homeward.get()).toBe(true);
    // ...but Journeys, which draws it, is off screen until the pop starts: the page stays drawn.
    expect((await pageStyle()).opacity).toBe(1);
    flightMotion.popping.set(true);
    expect((await pageStyle()).opacity).toBe(0);
  });

  it('on iOS lets a page flying home go after 600 ms should the pop never start, so it can never stay up', async () => {
    jest.useFakeTimers();
    try {
      await page();
      drag([[LET_GO + 20, 0]]);
      on('onDeactivate')({ velocityY: 0 });
      expect((await pageStyle()).opacity).toBe(1);
      await act(async () => jest.advanceTimersByTime(599));
      expect((await pageStyle()).opacity).toBe(1);
      await act(async () => jest.advanceTimersByTime(1));
      expect((await pageStyle()).opacity).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('on Android lets a page flying home go in the frame it is let go, as Journeys is drawn under it', async () => {
    Platform.OS = 'android';
    await page();
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect((await pageStyle()).opacity).toBe(0);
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
    on('onDeactivate')({ velocityY: 0 });
    // Still shrunk around the point first grabbed (y 300), so the photo flies home from where it is drawn.
    expect(onRelease).toHaveBeenCalledWith(heroRectAt(150, 300, Dimensions.get('window'), 600), 0);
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
    on('onDeactivate')({ velocityY: 0 });
    const at = follow(unfollow(-20, window.height) + 200, window.height);
    expect(at).toBeGreaterThan(LET_GO);
    const rect = onRelease.mock.calls[0]?.[0] as ReturnType<typeof heroRectAt>;
    const expected = heroRectAt(at, 300, window, 600);
    expect(rect.y).toBeCloseTo(expected.y, 6);
    expect(rect.height).toBeCloseTo(expected.height, 6);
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
