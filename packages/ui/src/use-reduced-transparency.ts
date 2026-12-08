import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/**
 * Whether the phone asks for solid surfaces in place of see-through ones (A1). iOS: Settings →
 * Accessibility → Display & Text Size → Reduce Transparency. Android has no such setting; High
 * contrast text is the nearest ask (it is what people turn on when text over a backdrop is hard to
 * read), so it stands in there. Under it, status veils, the `TopTint` wash and any blurred header
 * become the solid ground: a veil is either fully in or out, with no fading edge.
 *
 * One listener for the whole app, attached while anything reads it; the answer survives between
 * screens, so a screen opening after the first never draws a frame of glass before it knows.
 */

let current = false;
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;

function publish(next: boolean) {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

function attach() {
  const android = Platform.OS === "android";
  const subscription = AccessibilityInfo.addEventListener(android ? "highTextContrastChanged" : "reduceTransparencyChanged", publish);
  let live = true;
  const ask = android ? AccessibilityInfo.isHighTextContrastEnabled() : AccessibilityInfo.isReduceTransparencyEnabled();
  // A phone that cannot answer keeps the glass: the setting is an ask, not a requirement.
  ask.then(
    (answer) => {
      if (live) publish(answer);
    },
    () => undefined,
  );
  return () => {
    live = false;
    subscription.remove();
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!detach) detach = attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

function snapshot() {
  return current;
}

/** True while the phone asks for solid surfaces (iOS Reduce Transparency; Android High contrast text). */
export function useReducedTransparency() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
