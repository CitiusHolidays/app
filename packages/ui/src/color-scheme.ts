import { useSyncExternalStore } from "react";
import { Appearance, AppState, type ColorSchemeName, TurboModuleRegistry, type TurboModule } from "react-native";

/**
 * The phone's light or dark setting, kept in step with the phone while the app runs.
 *
 * React Native's `useColorScheme` only moves when the native side sends `appearanceChanged`; it
 * keeps the scheme it last heard about and never asks again. The customer app's Android 16 release
 * build drew light after the phone went dark, until a cold start (Connect, wired the same way,
 * followed). This store still takes that event, and also asks the phone itself whenever there is a
 * reason to think the setting moved: the app coming back to the foreground, or a configuration
 * change the app hears about another way (`refreshColorScheme`).
 */

type Scheme = "light" | "dark";

interface AppearanceModule extends TurboModule {
  getColorScheme(): ColorSchemeName | null;
}

const listeners = new Set<() => void>();
let current: Scheme | null = null;

const toScheme = (value: ColorSchemeName | null | undefined): Scheme => (value === "dark" ? "dark" : "light");

/** The phone's scheme now, from the native module itself rather than React Native's last-heard copy. */
function askThePhone(): Scheme {
  const native = TurboModuleRegistry.get<AppearanceModule>("Appearance");
  return toScheme(native ? native.getColorScheme() : Appearance.getColorScheme());
}

function set(next: Scheme) {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

/** Asks the phone for its scheme again; a change re-renders every screen that reads it. */
export function refreshColorScheme() {
  set(askThePhone());
}

function snapshot(): Scheme {
  current ??= askThePhone();
  return current;
}

let detach: (() => void) | null = null;

/** The native subscriptions are shared: made with the first reader, dropped with the last. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!detach) {
    const appearance = Appearance.addChangeListener(({ colorScheme }) => set(toScheme(colorScheme)));
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshColorScheme();
    });
    detach = () => {
      appearance.remove();
      appState.remove();
    };
    // The scheme may have moved between the first render and this subscription.
    refreshColorScheme();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

/** The phone's scheme, re-rendering when it changes. */
export function useColorSchemeLive(): Scheme {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
