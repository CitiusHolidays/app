import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

import { guessBarTop } from './accessory-metrics';

/**
 * A layer over a tab screen for what floats above the tab bar (the tab accessory, the orb pill).
 * It is its own safe-area provider, so the native side measures its bottom inset from this very
 * view: on iOS the tab bar plus the home indicator, as UIKit reports it for the screen; on Android,
 * where native tabs already end the screen at the bar, nothing. Gesture and 3-button navigation,
 * and every iOS bar height, come out right without a number for each.
 */
export function TabDock({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  // A guess for the first frame only; the provider reports the measured inset straight after.
  const [initial] = useState(() => ({ frame, insets: { ...insets, bottom: guessBarTop(Platform.OS, insets.bottom) } }));
  return (
    <SafeAreaProvider initialMetrics={initial} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {children}
    </SafeAreaProvider>
  );
}

/** Inside a `TabDock`: how far above the screen's bottom edge the tab bar starts. */
export function useBarTop() {
  return useSafeAreaInsets().bottom;
}
