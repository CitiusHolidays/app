import * as SplashScreen from 'expo-splash-screen';
import { useSyncExternalStore } from 'react';

/**
 * The launch splash's exit: a short fade on both platforms (Android's default is 400 ms, iOS cuts),
 * the same budget as the customer app's.
 */
export const SPLASH_OUT_MS = 150;
/**
 * The longest a signed-out cold start keeps the splash up waiting for sign-in's photo to be drawn
 * before it goes anyway.
 */
export const FIRST_PAINT_LIMIT_MS = 500;

SplashScreen.setOptions({ duration: SPLASH_OUT_MS, fade: true });

type Phase = 'covered' | 'leaving' | 'gone';
let phase: Phase = 'covered';
let leaving: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function moveTo(next: Phase) {
  phase = next;
  listeners.forEach((listener) => listener());
}

/**
 * Takes the launch splash away, once (later calls do nothing). Call it when the first screen is
 * on screen: a screen still being attached leaves the splash onto whatever was under it. First
 * screens' entrances start once its fade has finished (`useLaunchGone`).
 */
export function revealApp() {
  if (phase !== 'covered') return;
  moveTo('leaving');
  void SplashScreen.hideAsync().catch(() => undefined);
  leaving = setTimeout(() => moveTo('gone'), SPLASH_OUT_MS);
}

/**
 * Tests only: back to a cold start, splash up. The app launches once per process; a test file
 * that checks more than one launch calls this before each.
 */
export function resetLaunchForTests() {
  clearTimeout(leaving);
  leaving = undefined;
  moveTo('covered');
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const isGone = () => phase === 'gone';

/**
 * Whether the launch splash has finished leaving (always true after the launch). A first screen
 * mounted under the splash holds its entrance until then, so the entrance is seen.
 */
export function useLaunchGone() {
  return useSyncExternalStore(subscribe, isGone);
}
