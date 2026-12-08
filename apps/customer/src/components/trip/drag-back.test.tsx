import { render, screen } from '@testing-library/react-native';
import { GestureStateManager } from 'react-native-gesture-handler';
import { StyleSheet, View } from 'react-native';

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
  usePanGesture: (config: Record<string, unknown>) => {
    gesture.config = config;
    return {};
  },
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));

const reanimated = jest.requireMock('react-native-reanimated') as { useReducedMotion: () => boolean };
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
  const realReduced = reanimated.useReducedMotion;
  afterEach(() => {
    flightMotion.progress.set(0);
    reanimated.useReducedMotion = realReduced;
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

  it('still drags back under reduced motion, leaving with the route’s fade rather than a flight home', async () => {
    reanimated.useReducedMotion = () => true;
    const onRelease = jest.fn();
    await page({ onRelease });
    expect(gesture.config.enabled).not.toBe(false);
    flightMotion.shown.set(0);
    drag([[LET_GO + 20, 0]]);
    on('onDeactivate')({ velocityY: 0 });
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(flightMotion.shown.get()).toBe(0);
  });
});
