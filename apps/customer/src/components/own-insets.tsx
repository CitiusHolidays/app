import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/**
 * The safe area of this screen itself. The app's own insets are the window's, but on iPhone a screen
 * opened over a sheet (an invite link over "Enter an invite link") is a sheet too, which starts below
 * the clock: counting the clock again left 50 points of nothing over its way out. For the screens
 * with no header bar that a link or a notification can open on top of anything.
 */
export function OwnInsets({ children }: { children: ReactNode }) {
  return <SafeAreaProvider>{children}</SafeAreaProvider>;
}
