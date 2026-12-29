import { EASE_OUT, motion, space, Surface, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SCRIM_IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const SHEET_IN = FadeInDown.duration(motion.fast).easing(EASE_OUT);
const OUT = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/** A short task over the headcount, which stays behind it. A tap outside closes it. */
export function BottomSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) => state.height);
  return (
    <Animated.View accessibilityViewIsModal exiting={OUT} onAccessibilityEscape={onClose} style={styles.over}>
      <Animated.View entering={SCRIM_IN} style={StyleSheet.absoluteFill}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: theme.color.navy }]} />
      </Animated.View>
      <Animated.View entering={SHEET_IN} style={styles.sheet}>
        <Surface style={styles.body} variant="sheet">
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
            <View style={{ height: Math.max(insets.bottom, keyboard) + space.md }} />
          </ScrollView>
        </Surface>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { flexShrink: 1, paddingBottom: 0 },
  over: { bottom: 0, justifyContent: 'flex-end', left: 0, position: 'absolute', right: 0, top: 0 },
  scrim: { opacity: 0.55 },
  sheet: { maxHeight: '88%' },
});
