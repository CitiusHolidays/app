import type { ReactNode } from 'react';
import { useIsFocused } from 'expo-router';
import { Platform, View } from 'react-native';

/**
 * Keeps a screen out of TalkBack's reach while a transparent modal is over it (the passport
 * viewer on Android, `passportOptions`). That modal leaves the screen under it drawn, so Android
 * would leave it in the accessibility tree too, and a swipe could walk from the passport into the
 * trip behind it. A screen that is not focused is covered by another one; opaque ones are not
 * drawn anyway, so hiding them changes nothing. iOS presents the passport as a sheet, which is
 * modal to VoiceOver already, so there this is a plain pass-through.
 */
export function CoveredScreen({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  if (Platform.OS !== 'android') return children;
  return (
    <View importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'} style={{ flex: 1 }} testID="covered-screen">
      {children}
    </View>
  );
}
