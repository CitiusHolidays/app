// Gesture Handler's own Jest setup: a mocked native module, so gestures can be fired from tests.
import 'react-native-gesture-handler/jestSetup';

// Reanimated 4.7's own mock initialises the native CSS runtime and throws under Jest, so the app
// tests use a stand-in for the exports the app touches: entrance builders record their chain (each
// call makes a new object holding the builder's name and every call made on it, so a test can tell
// two fades of different lengths apart, NOTICE_IN from FADE_IN), animated components are plain ones,
// and animations jump to their end. Motion is checked on device.
jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native');
  /** What a test may read off a builder: `animation` (FadeIn, …) and `calls` ([['duration', [200]], …]). */
  const builder = (animation: string, calls: readonly (readonly [string, readonly unknown[]])[] = []): object =>
    new Proxy(
      { animation, calls },
      {
        // Jest and React probe objects for these; a builder has none of them.
        get: (target, key) =>
          typeof key === 'symbol' || key in target || ['$$typeof', 'asymmetricMatch', 'nodeType', 'then', 'toJSON'].includes(key)
            ? (target as Record<string | symbol, unknown>)[key]
            : (...args: unknown[]) => builder(animation, [...calls, [key, args]]),
      }
    );
  const curve = () => () => 0;
  return {
    __esModule: true,
    cancelAnimation: () => undefined,
    cubicBezier: () => 'ease-out',
    default: { createAnimatedComponent: (component: unknown) => component, FlatList: RN.FlatList, ScrollView: RN.ScrollView, Text: RN.Text, View: RN.View },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    Easing: { bezier: curve, ease: () => 0, in: curve, inOut: curve, linear: () => 0, out: curve },
    FadeIn: builder('FadeIn'),
    isSharedValue: () => false,
    FadeInDown: builder('FadeInDown'),
    FadeInRight: builder('FadeInRight'),
    FadeInUp: builder('FadeInUp'),
    FadeOut: builder('FadeOut'),
    FadeOutDown: builder('FadeOutDown'),
    FadeOutUp: builder('FadeOutUp'),
    Keyframe: class {
      duration() {
        return this;
      }
      delay() {
        return this;
      }
    },
    LinearTransition: builder('LinearTransition'),
    ReduceMotion: { Always: 'always', Never: 'never', System: 'system' },
    // Draws nothing; records what the app tells Reanimated about Reduce Motion.
    ReducedMotionConfig: jest.fn(() => null),
    ZoomIn: builder('ZoomIn'),
    // Linear between the first and last stops, clamped: enough for a style at rest.
    interpolate: (value: number, input: number[], output: number[]) => {
      const t = Math.min(1, Math.max(0, (value - input[0]!) / (input[input.length - 1]! - input[0]! || 1)));
      return output[0]! + t * (output[output.length - 1]! - output[0]!);
    },
    LayoutAnimationConfig: ({ children }: { children: unknown }) => children,
    makeMutable: (initial: unknown) => {
      let value = initial;
      return { get: () => value, set: (next: unknown) => (value = next) };
    },
    useAnimatedReaction: () => undefined,
    useAnimatedScrollHandler: () => () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (derive: () => unknown) => {
      const value = derive();
      return { get: () => value, set: () => undefined };
    },
    useReducedMotion: () => false,
    // One value per component, kept across renders, as Reanimated does.
    useSharedValue: (initial: unknown) => {
      const { useState } = jest.requireActual('react');
      const [shared] = useState(() => {
        let value = initial;
        return { get: () => value, set: (next: unknown) => (value = next) };
      });
      return shared;
    },
    withDelay: (_delay: number, animation: unknown) => animation,
    withRepeat: (animation: unknown) => animation,
    withSequence: (...animations: unknown[]) => animations[animations.length - 1],
    withSpring: (to: unknown) => to,
    withTiming: (to: unknown) => to,
  };
});
// Worklets' native runtime is not there under Jest: a call across threads, either way, runs at once.
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  impactAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Error: 'error', Success: 'success', Warning: 'warning' },
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-IN' }],
}));
