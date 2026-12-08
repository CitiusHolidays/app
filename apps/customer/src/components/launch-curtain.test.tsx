import { act, render, screen } from '@testing-library/react-native';
import { PixelRatio, StyleSheet, Text } from 'react-native';
import { useEffect } from 'react';

import {
  CURTAIN_GONE_LIMIT_MS,
  CURTAIN_OUT_MS,
  FIRST_PAINT_LIMIT_MS,
  LaunchCurtain,
  TEXTURE_LAYERS,
  useLaunchDone,
  useLaunchPainted,
  useLaunchShown,
} from './launch-curtain';
import { planeFrame } from './launch-planes';

/** Every timed animation started, by duration; a delay would show up as `withDelay`. */
const mockTimings: number[] = [];
const mockDelays: number[] = [];
/**
 * When set, a timed animation's end is held until the test calls `finish` (as a busy UI thread
 * holds the curtain's fade on a cold start); otherwise timings finish at once.
 */
const mockHeld: { hold: boolean; ends: ((finished: boolean) => void)[] } = { ends: [], hold: false };

// Motion is checked on device; here timings finish at once so the hand-off logic can be tested.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  // Layout animations are built at import time by the shared motion module: any chain returns itself.
  const layoutAnimation: object = new Proxy({}, { get: () => () => layoutAnimation });
  return {
    __esModule: true,
    FadeIn: layoutAnimation,
    FadeInDown: layoutAnimation,
    FadeInRight: layoutAnimation,
    FadeOut: layoutAnimation,
    Keyframe: class {
      duration() {
        return layoutAnimation;
      }
    },
    LinearTransition: layoutAnimation,
    ReduceMotion: { Never: 'never', System: 'system' },
    ZoomIn: layoutAnimation,
    cubicBezier: () => 'ease-out',
    // Gesture Handler (under the shared press feedback) wraps components and checks values at load.
    default: { createAnimatedComponent: (component: unknown) => component, View },
    isSharedValue: () => false,
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    // Stable across renders, as the real shared value is.
    useSharedValue: (initial: unknown) => {
      const { useState } = jest.requireActual('react');
      const [shared] = useState(() => {
        let value = initial;
        return { get: () => value, set: (next: unknown) => (value = next) };
      });
      return shared;
    },
    withTiming: (to: unknown, config: { duration?: number } | undefined, done?: (finished: boolean) => void) => {
      mockTimings.push(config?.duration ?? 0);
      if (mockHeld.hold && done) mockHeld.ends.push(done);
      else done?.(true);
      return to;
    },
    Easing: { bezier: () => () => 0, inOut: () => () => 0, sin: () => 0 },
    withDelay: (delay: number, animation: unknown) => {
      mockDelays.push(delay);
      return animation;
    },
    withRepeat: (animation: unknown) => animation,
    withSequence: (...animations: unknown[]) => animations[animations.length - 1],
  };
});
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
// hideAsync settles once the splash has left the screen (expo-splash-screen is patched for it); here
// at once, unless a test holds it.
jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined), setOptions: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View testID="image" {...props} /> };
});

const SplashScreen = jest.requireMock<{ hideAsync: jest.Mock; setOptions: jest.Mock }>('expo-splash-screen');
// Read before any test clears the mocks: it is set once, when the module loads.
const splashOptions = SplashScreen.setOptions.mock.calls[0]?.[0] as { duration: number; fade: boolean } | undefined;

function ReadyWhen({ ready }: { ready: boolean }) {
  const done = useLaunchDone();
  useEffect(() => {
    if (ready) done();
  }, [done, ready]);
  return <Text>First screen</Text>;
}

/** A first screen led by a photo (sign-in): ready at once, shown only once its photo is drawn. */
function PhotoScreen({ drawn }: { drawn: boolean }) {
  const done = useLaunchDone();
  const painted = useLaunchPainted();
  const shown = useLaunchShown();
  useEffect(() => done('paint'), [done]);
  useEffect(() => {
    if (drawn) painted();
  }, [drawn, painted]);
  return <Text>{shown ? 'Entrance started' : 'Entrance held'}</Text>;
}

/** A first screen with an entrance held for the launch, ready when told. */
function EntranceWhen({ ready }: { ready: boolean }) {
  const done = useLaunchDone();
  const shown = useLaunchShown();
  useEffect(() => {
    if (ready) done();
  }, [done, ready]);
  return <Text>{shown ? 'Entrance started' : 'Entrance held'}</Text>;
}

/**
 * The next JS task, by when the commit that asked for the splash to go is mounted. A zero-delay
 * timer set from inside another timer's callback waits 4 ms, as in browsers.
 */
async function nextTask() {
  await act(async () => jest.advanceTimersByTime(4));
}

/** The native splash's fade is held until the test says it has finished. */
function holdNativeFade() {
  const fade = { finish: () => undefined as void };
  SplashScreen.hideAsync.mockImplementationOnce(() => new Promise<void>((resolve) => (fade.finish = resolve)));
  return fade;
}

/** The first image is the texture; it reports onDisplay once decoded. */
function showTexture() {
  const [image] = screen.getAllByTestId('image');
  (image?.props as { onDisplay: () => void }).onDisplay();
}

describe('launch curtain', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    SplashScreen.hideAsync.mockClear();
    mockTimings.length = 0;
    mockDelays.length = 0;
    mockHeld.hold = false;
    mockHeld.ends.length = 0;
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps the native splash until the texture is on screen, then hides it', async () => {
    await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    await act(async () => showTexture());
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
  });

  it('stays over the app until it is ready, then goes', async () => {
    const view = await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    await act(async () => showTexture());
    await nextTask();
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    await view.rerender(
      <LaunchCurtain>
        <ReadyWhen ready />
      </LaunchCurtain>
    );
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('First screen')).toBeOnTheScreen();
  });

  it("tiles the website's doodles at their native size, never enlarged", async () => {
    await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    const tiles = screen.getAllByTestId('image').slice(0, -2); // the last two images are the planes
    const first = StyleSheet.flatten(tiles[0]?.props.style);
    expect(first.width).toBeCloseTo(1919 / PixelRatio.get());
    expect(first.height).toBeCloseTo(956 / PixelRatio.get());
    expect(tiles.length % TEXTURE_LAYERS).toBe(0);
    expect(tiles.length).toBeGreaterThanOrEqual(TEXTURE_LAYERS);
  });

  it('never strands the app behind the native splash if the texture does not load', async () => {
    await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    await act(async () => jest.advanceTimersByTime(1500));
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
  });

  it('shows no curtain when the first screen is ready under the native splash', async () => {
    await render(
      <LaunchCurtain>
        <ReadyWhen ready />
      </LaunchCurtain>
    );
    // No texture: the native splash fades straight onto the first screen.
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('First screen')).toBeOnTheScreen();
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(mockTimings).toEqual([]);
    await act(async () => jest.advanceTimersByTime(1500));
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('never delays first content: it renders under the curtain at once, and the exit is short and undelayed', async () => {
    const view = await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    // The app is mounted underneath from the first render.
    expect(screen.getByText('First screen')).toBeOnTheScreen();
    // The texture never arrives: the curtain still leaves as soon as the app is ready.
    await act(async () => jest.advanceTimersByTime(1500));
    await nextTask();
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    // Only the exit counts from here (the planes' hover loop is the wait, not the exit).
    mockTimings.length = 0;
    await view.rerender(
      <LaunchCurtain>
        <ReadyWhen ready />
      </LaunchCurtain>
    );
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(mockTimings.length).toBeGreaterThan(0);
    expect(Math.max(...mockTimings)).toBeLessThanOrEqual(150);
    expect(mockDelays).toEqual([]);
  });

  it('fades the native splash out within the same budget', () => {
    expect(CURTAIN_OUT_MS).toBeLessThanOrEqual(150);
    expect(splashOptions).toEqual({ duration: CURTAIN_OUT_MS, fade: true });
  });

  it('waits for the first screen\'s photo, leaves onto it, and starts its entrance once it has gone (CH11, then CH3)', async () => {
    const fade = holdNativeFade();
    const view = await render(
      <LaunchCurtain>
        <PhotoScreen drawn={false} />
      </LaunchCurtain>
    );
    await nextTask();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await view.rerender(
      <LaunchCurtain>
        <PhotoScreen drawn />
      </LaunchCurtain>
    );
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    // The splash is still fading: an entrance started now would play under it.
    await act(async () => jest.advanceTimersByTime(CURTAIN_OUT_MS * 2));
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await act(async () => fade.finish());
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('asks the native splash to go only from the next JS task, once the first screen it leaves onto is mounted (C-1)', async () => {
    await render(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    // The first screen's commit is mounted at the end of this task: asked for in it, the splash
    // could fade before the screen is there.
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('under the native splash, starts the entrance only once the splash reports it has gone, however late (C-1)', async () => {
    const fade = holdNativeFade();
    await render(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    await nextTask();
    // A busy cold start: the fade starts late and ends late.
    await act(async () => jest.advanceTimersByTime(CURTAIN_GONE_LIMIT_MS - 100));
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await act(async () => fade.finish());
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('under the native splash, never holds the entrance for good when the splash never reports it has gone', async () => {
    SplashScreen.hideAsync.mockImplementationOnce(() => new Promise<void>(() => undefined));
    await render(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    await act(async () => jest.advanceTimersByTime(CURTAIN_GONE_LIMIT_MS - 1));
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('under the native splash, starts the entrance at once when the request to hide it fails', async () => {
    SplashScreen.hideAsync.mockImplementationOnce(async () => {
      throw new Error('no splash module');
    });
    await render(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    await nextTask();
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('over the curtain, fades it only once the native splash above it has finished leaving (C-1)', async () => {
    const fade = holdNativeFade();
    const view = await render(
      <LaunchCurtain>
        <EntranceWhen ready={false} />
      </LaunchCurtain>
    );
    // The texture is in: the native splash starts to fade onto the curtain, its double...
    await act(async () => showTexture());
    await nextTask();
    // ...and the first screen is ready before that fade has finished.
    await view.rerender(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    await act(async () => jest.advanceTimersByTime(CURTAIN_OUT_MS * 2));
    // The curtain holds: a fade under the native one would go unseen, and the entrance would start
    // under the native splash.
    expect(mockTimings).not.toContain(CURTAIN_OUT_MS);
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await act(async () => fade.finish());
    expect(mockTimings).toContain(CURTAIN_OUT_MS);
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('over the curtain, starts the first screen\'s entrance as the curtain begins to fade, so the photo never waits on an empty sheet (#91 F5)', async () => {
    const view = await render(
      <LaunchCurtain>
        <EntranceWhen ready={false} />
      </LaunchCurtain>
    );
    await act(async () => showTexture());
    await nextTask();
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    // The UI thread is busy with the first screen's mount: the fade's end comes late.
    mockHeld.hold = true;
    await view.rerender(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    // In the commit that starts the curtain's fade: the two overlap rather than run one after the other.
    expect(mockTimings).toContain(CURTAIN_OUT_MS);
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
    // The curtain itself stays until its fade has finished, however late.
    await act(async () => jest.advanceTimersByTime(CURTAIN_OUT_MS * 4));
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    await act(async () => mockHeld.ends.forEach((end) => end(true)));
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('never leaves the curtain up for good when its fade does not report its end', async () => {
    const view = await render(
      <LaunchCurtain>
        <EntranceWhen ready={false} />
      </LaunchCurtain>
    );
    await act(async () => showTexture());
    await nextTask();
    mockHeld.hold = true;
    await view.rerender(
      <LaunchCurtain>
        <EntranceWhen ready />
      </LaunchCurtain>
    );
    await act(async () => jest.advanceTimersByTime(CURTAIN_GONE_LIMIT_MS - 1));
    expect(screen.getByLabelText('Citius')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(1));
    // A blue left over the started entrance would hide it.
    expect(screen.queryByLabelText('Citius')).not.toBeOnTheScreen();
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('fades the planes where they are on the way out, with no lift (F14)', () => {
    // Mid-exit and at its end, at rest or caught mid-breath: never moved away, only fading.
    for (const hover of [0, 1]) {
      for (const exit of [0.5, 1]) {
        const frame = planeFrame(exit, hover, 1.5);
        expect(frame.opacity).toBeCloseTo(1 - exit);
        for (const step of frame.transform) {
          for (const offset of Object.values(step)) expect(Math.abs(offset)).toBeLessThanOrEqual(4 * (1 - exit) * 1.5);
        }
      }
    }
    expect(planeFrame(1, 1, 1.5).transform).toEqual([{ translateX: 0 }, { translateY: -0 }]);
  });

  it('never waits longer than the limit for a photo that is not drawn', async () => {
    await render(
      <LaunchCurtain>
        <PhotoScreen drawn={false} />
      </LaunchCurtain>
    );
    await act(async () => jest.advanceTimersByTime(FIRST_PAINT_LIMIT_MS - 1));
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    await nextTask();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });

  it('lets the planes take one breath while it waits, not a loop', async () => {
    await render(
      <LaunchCurtain>
        <ReadyWhen ready={false} />
      </LaunchCurtain>
    );
    await act(async () => showTexture());
    await nextTask();
    // The texture's fade, then one breath up and back.
    expect(mockTimings).toHaveLength(3);
    expect(mockTimings.slice(-2).reduce((sum, ms) => sum + ms, 0)).toBeLessThanOrEqual(1500);
  });
});
