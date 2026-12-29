import type { ReactNode } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

/**
 * Lays its text out unseen, each on a line as long as it needs, and says how wide the widest is. It
 * takes no room, and is hidden by opacity: Android draws clear text in black.
 */
export function Measured({ children, onWidth, testID }: { children: ReactNode; onWidth: (width: number) => void; testID?: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.out}>
      <View style={styles.line}>
        <View onLayout={(event: LayoutChangeEvent) => onWidth(Math.ceil(event.nativeEvent.layout.width))} style={styles.words} testID={testID}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Longer than any name, so nothing measured in it wraps.
  line: { flexDirection: 'row', width: 4000 },
  out: { height: 0, left: 0, opacity: 0, overflow: 'hidden', position: 'absolute', top: 0, width: 0 },
  words: { alignItems: 'flex-start' },
});
