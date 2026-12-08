import { useIsFocused } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';

/**
 * Whether a photo is under the status bar on Journeys (the cover layout, scrolled to the top), so
 * the tabs' screen turns its status bar light. Journeys writes it as the scroll crosses the
 * cover's edge (once per crossing); the tabs layout reads it.
 */
let photoUnder = false;
const listeners = new Set<() => void>();

export function setPhotoUnderStatusBar(next: boolean) {
  if (next === photoUnder) return;
  photoUnder = next;
  for (const listener of listeners) listener();
}

export function usePhotoUnderStatusBar() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => photoUnder,
    () => photoUnder
  );
}

/**
 * A screen's status-bar style that stands still while another screen covers it. react-native-screens
 * applies a screen's style the moment it changes, even under a modal: Journeys going out of focus
 * as a trip opens over it used to turn the tabs' style dark and, with it, the trip's icons over
 * its photo. The covered screen keeps the style it had; uncovered, it follows `style` again.
 */
export function useHeldWhileCovered<Style extends string>(style: Style): Style {
  const focused = useIsFocused();
  const [held, setHeld] = useState(style);
  // Remembered from the last focused render (React's "previous value" pattern), not from an effect.
  if (focused && held !== style) setHeld(style);
  return focused ? style : held;
}
