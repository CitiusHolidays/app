import { EASE_OUT, Icon, motion, PressableScale, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useI18n } from '@/i18n/i18n';

/** The pill drops 8 pt into place from the top edge as it fades in (250 ms); it leaves by fading (150). */
const PILL_IN = FadeInDown.duration(motion.fast)
  .easing(EASE_OUT)
  .withInitialValues({ transform: [{ translateY: -motion.distance.base }] });
/** Reduced motion: opacity only. */
const PILL_IN_REDUCED = FadeIn.duration(motion.fast).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const PILL_OUT = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * "New update", at the top of the Updates tab while a message has landed out of sight (F11). A tap
 * takes the list back to the top. The rows themselves never animate.
 */
export function NewUpdatePill({ onPress, top }: { onPress: () => void; top: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const { t } = useI18n();
  return (
    <View pointerEvents="box-none" style={[styles.dock, { top }]}>
      <Animated.View entering={reduced ? PILL_IN_REDUCED : PILL_IN} exiting={PILL_OUT}>
        <PressableScale
          accessibilityHint={t('updates.newUpdateHint')}
          accessibilityLabel={t('updates.newUpdate')}
          accessibilityLiveRegion="polite"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onPress}
          style={[styles.pill, { backgroundColor: theme.color.panel, borderColor: theme.color.onNavyOff, boxShadow: theme.elevation.float }]}
        >
          <Icon color={theme.color.onNavy} ios="arrow.up" md="arrow_upward" size={14} />
          <Text tone="onNavy" variant="label">
            {t('updates.newUpdate')}
          </Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  pill: {
    alignItems: 'center',
    borderRadius: corners.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space.xs + 2,
    minHeight: 36,
    paddingHorizontal: space.md + 2,
  },
});
