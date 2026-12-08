import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { ReducedMotionConfig, ReduceMotion, useReducedMotion as useReducedMotionAtStart } from "react-native-reanimated";

/**
 * Whether the phone asks for reduced motion, following the setting live. iOS: Settings →
 * Accessibility → Motion → Reduce Motion; Android: Remove animations. Reanimated reads the setting
 * once, when the app starts, so its own `useReducedMotion` and every animation left on
 * `ReduceMotion.System` would keep the old answer until a relaunch. Here the start-up answer holds
 * until the phone reports a change, and `MotionPreference` (in `ThemeProvider`) hands the new
 * answer to Reanimated, so `ReduceMotion.System` follows it too.
 *
 * One listener for the whole app, attached while anything reads it. Both platforms report a change
 * made while the app was in the background as it comes back.
 */

/** The phone's latest report, or null while it has reported nothing since the app started. */
let reported: boolean | null = null;
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;

function publish(next: boolean) {
  if (next === reported) return;
  reported = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!detach) {
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", publish);
    detach = () => subscription.remove();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

function snapshot() {
  return reported;
}

/** True while the phone asks for reduced motion, updated when the setting changes. */
export function useReducedMotion() {
  const atStart = useReducedMotionAtStart();
  return useSyncExternalStore(subscribe, snapshot, snapshot) ?? atStart;
}

/**
 * Hands a change of the setting to Reanimated, so animations on `ReduceMotion.System` follow it.
 * Draws nothing; renders Reanimated's override only once the setting differs from the start-up
 * answer Reanimated already has.
 */
export function MotionPreference() {
  const atStart = useReducedMotionAtStart();
  const reduced = useReducedMotion();
  return reduced === atStart ? null : <ReducedMotionConfig mode={reduced ? ReduceMotion.Always : ReduceMotion.Never} />;
}
