import { space, Text, useAppTheme, useReducedMotion, useReducedTransparency } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoundBackButton } from '@/components/round-button';

/**
 * Wayfinding once the photo has scrolled away: a bar of chrome glass, the sheet showing faintly
 * through it, with the destination centred in the serif (Direction A) and a way back. It fades in
 * as the sheet reaches the top (scroll-linked on the UI thread, so it tracks the finger and
 * reverses with it). Reduced motion keeps the fade and drops the 6pt drop-in; Reduce Transparency
 * makes the bar solid paper.
 */
export function CompactBar({ onSheet, scrollY, sheetTop, title }: { onSheet: boolean; scrollY: SharedValue<number>; sheetTop: SharedValue<number>; title: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const solid = useReducedTransparency();
  const barStyle = useAnimatedStyle(() => {
    const top = sheetTop.get();
    const shown = top > 0 ? interpolate(scrollY.get(), [top - 48, top], [0, 1], Extrapolation.CLAMP) : 0;
    return { opacity: shown, transform: [{ translateY: reduced ? 0 : (1 - shown) * -6 }] };
  });
  return (
    <Animated.View
      // Out of the screen reader's way while it is faded out over the photo.
      accessibilityElementsHidden={!onSheet}
      importantForAccessibility={onSheet ? 'auto' : 'no-hide-descendants'}
      pointerEvents={onSheet ? 'box-none' : 'none'}
      style={[
        styles.bar,
        { backgroundColor: solid ? theme.color.card : theme.color.chrome, borderBottomColor: theme.color.chromeEdge, paddingHorizontal: theme.frame, paddingTop: insets.top + space.xs },
        barStyle,
      ]}
    >
      <RoundBackButton onPaper />
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title} variant="section">
        {title}
      </Text>
      {/* As wide as the back button, so the title sits in the middle of the screen. */}
      <View style={{ width: theme.minTarget }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.md,
    left: 0,
    paddingBottom: space.sm,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  title: { flex: 1, textAlign: 'center' },
});
