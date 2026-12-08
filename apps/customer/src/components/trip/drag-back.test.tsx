import { render, screen } from '@testing-library/react-native';
import { GestureStateManager } from 'react-native-gesture-handler';
import { Platform, StyleSheet, View } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';
import { haptic } from '@citius/ui/src/haptics';

import { flightMotion } from '@/components/journeys/flight';

import { DragBack } from './drag-back';
import { LET_GO } from './drag-back-motion';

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

async function page({ onRelease = jest.fn(), revealOnLanding }: { onRelease?: jest.Mock; revealOnLanding?: boolean } = {}) {
  await render(
    <ThemeProvider theme={customerTheme}>
      <DragBack flying heroHeight={600} onRelease={onRelease} revealOnLanding={revealOnLanding} scrollY={scrollY}>
        <View testID="trip" />
      </DragBack>
    </ThemeProvider>
  );
  return StyleSheet.flatten(screen.getByTestId('trip').parent?.props.style) as { borderRadius?: number; opacity?: number; overflow?: string };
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
