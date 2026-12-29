// Gesture Handler's own Jest setup: a mocked native module, so gestures can be fired from tests.
import 'react-native-gesture-handler/jestSetup';

// Reanimated 4.7's own mock initialises the native CSS runtime and throws under Jest, so the app
// tests use a minimal stand-in for the exports the UI package uses. Motion is checked on
// device, not in unit tests.
jest.mock('react-native-reanimated', () => {
  const { Fragment } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  // Layout-animation builders chain (FadeInUp.duration(160).easing(...)); any call returns the builder.
  const builder: Record<string, unknown> = new Proxy({}, { get: () => () => builder });
  return {
    __esModule: true,
    cubicBezier: () => 'ease-out',
    cancelAnimation: () => undefined,
    default: { createAnimatedComponent: (component: unknown) => component, View },
    Easing: { bezier: () => () => 0, ease: () => 0, inOut: () => () => 0 },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    interpolate: () => 0,
    FadeIn: builder,
    isSharedValue: () => false,
    FadeInDown: builder,
    FadeInRight: builder,
    FadeInUp: builder,
    FadeOut: builder,
    FadeOutDown: builder,
    FadeOutUp: builder,
    LinearTransition: builder,
    ZoomIn: builder,
    Keyframe: class {
      duration() {
        return this;
      }
      delay() {
        return this;
      }
    },
    ReduceMotion: { Always: 'always', Never: 'never', System: 'system' },
    // Draws nothing; records what the app tells Reanimated about Reduce Motion.
    ReducedMotionConfig: jest.fn(() => null),
    LayoutAnimationConfig: Fragment,
    useAnimatedReaction: () => undefined,
    useAnimatedScrollHandler: () => undefined,
    // Gesture Handler composes the UI-thread handlers of gestures that run together; none run here.
    useComposedEventHandler: () => undefined,
    useAnimatedStyle: (factory: () => object) => factory(),
    useReducedMotion: () => false,
    // One value per component, kept across renders, as Reanimated does.
    useSharedValue: (initial: number) => {
      const { useState } = jest.requireActual('react');
      const [shared] = useState(() => {
        let value = initial;
        return { get: () => value, set: (next: number) => (value = typeof next === 'number' ? next : value) };
      });
      return shared;
    },
    // Animations jump to their end, so a shared value set with one reads as its target. `withTiming`
    // records its calls: a worklet keeps the function it was built with, so a later spy never sees it.
    withDelay: jest.fn((_delay: number, animation: unknown) => animation),
    withRepeat: (animation: unknown) => animation,
    withSequence: () => 0,
    withSpring: (to: unknown) => to,
    withTiming: jest.fn((to: unknown) => to),
  };
});
// Worklets' native runtime is not there under Jest: a call across threads, either way, runs at once.
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
// FlashList's own Jest setup: a 400×900 window and 100pt rows, so the first screens of a list render.
require('@shopify/flash-list/jestSetup');
// The keyboard controller's own Jest mock: plain ScrollView stand-ins, no native module.
jest.mock('react-native-keyboard-controller', () => jest.requireActual('react-native-keyboard-controller/jest'));
// The phone's random ids come from native code, which gives nothing here: every id would be the same.
jest.mock('expo-crypto', () => ({ ...jest.requireActual('expo-crypto'), randomUUID: () => jest.requireActual('node:crypto').randomUUID() }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  impactAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Error: 'error', Success: 'success', Warning: 'warning' },
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-linear-gradient', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, LinearGradient: View };
});
// The native PDF view (react-native-pdf, with react-native-blob-util under it) is not in Jest.
// A plain view stands in for it; tests that check its props mock it themselves.
jest.mock('react-native-pdf', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: () => createElement(View, { testID: 'native-pdf' }) };
});
jest.mock('react-native-blob-util', () => ({ __esModule: true, default: { fs: { dirs: {} } } }));
