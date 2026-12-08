import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

import { guessBarTop } from './accessory-metrics';

/**
 * A layer over a tab screen for what floats above the tab bar (the tab accessory, the orb pill).
 * On iOS it is its own safe-area provider, so the native side measures its bottom inset from this
 * very view: the tab bar plus the home indicator, as UIKit reports it for the screen, for every bar
 * height. On Android, native tabs already end the screen at the bar, so the bar starts at the
 * layer's bottom edge in gesture and 3-button navigation alike.
 *
 * Android gets a plain view, not a provider: the provider's Android view manager drops
 * `pointerEvents`, so a full-screen provider took every touch and Today could neither scroll nor
 * be tapped. iOS's provider is a regular view there and honours `box-none`.
 */
export function TabDock({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  // A guess for the first frame only; the provider reports the measured inset straight after.
  const [initial] = useState(() => ({ frame, insets: { ...insets, bottom: guessBarTop(Platform.OS, insets.bottom) } }));
  if (Platform.OS !== 'ios') {
    return (
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <SafeAreaInsetsContext.Provider value={{ ...insets, bottom: 0 }}>{children}</SafeAreaInsetsContext.Provider>
      </View>
    );
  }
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
