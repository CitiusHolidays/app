import type { ScheduleStep } from '@citius/core/src/schedule';
import { EASE_OUT, motion, PressableScale, space, Text, TEXT_SWAP_IN, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  LayoutAnimationConfig,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { useOneLine } from '@/components/one-line';
import { VEIL_FADE } from '@/components/status-veil';
import type { NextStop } from '@/features/plan/day-plan';
import { dayAndDate } from '@/features/trips/card-text';
import { useI18n } from '@/i18n/i18n';

/** Reduced motion: the day's name crossfades in place, with no rise. */
const SWAP_FADE = FadeIn.duration(motion.colorChange).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * The bar over the day plan (board pick 12's sticky bar): the day at the top of the list, with
 * a live dot on today, and the next stop, which brings it into view. It never scrolls; the list
 * passes under it, and its hairline comes in over the first 16 pt of that (as the status veils
 * do). A new day's name swaps in with a 4 pt rise; the first one is simply there. `footer` holds
 * the plan's freshness line, so it stays in sight wherever the list opened; `panel` (the day's
 * map pager) sits under it, out of the list, so its sideways paging never meets the list's scroll.
 */
export function DayBar({
  day,
  footer,
  next,
  onNext,
  panel,
  scrollY,
}: {
  day: ScheduleStep | null;
  footer?: ReactNode;
  next: NextStop | null;
  onNext: () => void;
  panel?: ReactNode;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const reduced = useReducedMotion();
  const oneLine = useOneLine('lead');
  // At a large text size the bar keeps to what fits it: the day and the next stop's time, both
  // growing less than the list, which has them at full size with every place.
  const large = useLargeText();
  const veil = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, VEIL_FADE], [0, 1], Extrapolation.CLAMP),
  }));
  const nextWords = next ? [next.stop.time, next.stop.place].filter(Boolean).join(' · ') : null;
  const nextShown = large ? (next?.stop.time ?? nextWords) : nextWords;
  return (
    <View style={[styles.bar, { backgroundColor: theme.color.paper, paddingHorizontal: theme.frame }]}>
      {day ? (
        <LayoutAnimationConfig skipEntering>
          <Animated.View entering={reduced ? SWAP_FADE : TEXT_SWAP_IN} key={day.key} style={styles.day}>
            {day.state === 'current' ? <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} /> : null}
            <Text maxFontSizeMultiplier={BAR_MAX_SCALE} numberOfLines={large ? undefined : 1} style={[styles.grow, large ? null : oneLine]} variant="bodyStrong">
              {dayAndDate(i18n, day)}
            </Text>
          </Animated.View>
        </LayoutAnimationConfig>
      ) : null}
      {next && nextWords ? (
        <PressableScale
          accessibilityHint={i18n.t('plan.showNext')}
          accessibilityLabel={i18n.t('plan.nextStop', { stop: nextWords })}
          accessibilityRole="button"
          hitSlop={{ bottom: 8, top: 8 }}
          onPress={onNext}
          style={styles.next}
        >
          <Text maxFontSizeMultiplier={BAR_MAX_SCALE} numberOfLines={1} style={styles.grow} tone="quiet" variant="meta">
            <Text tone="now" variant="meta">
              {i18n.t('trip.upNext')}
            </Text>
            {'  '}
            <Text tabular tone="ink" variant="meta">
              {nextShown}
            </Text>
          </Text>
        </PressableScale>
      ) : null}
      {footer}
      {panel ? <View style={styles.panel}>{panel}</View> : null}
      <Animated.View pointerEvents="none" style={[styles.veil, { backgroundColor: theme.color.line }, veil]} />
    </View>
  );
}

const BAR_MAX_SCALE = 1.4;

/** The space between the bar's lines; a footer (the freshness line) takes it back while empty. */
export const DAY_BAR_GAP = 2;

const styles = StyleSheet.create({
  bar: { gap: DAY_BAR_GAP, paddingBottom: space.sm, paddingTop: space.sm, zIndex: 1 },
  day: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  grow: { flexShrink: 1 },
  panel: { paddingTop: space.sm },
  next: { alignItems: 'center', flexDirection: 'row', minHeight: 32 },
  veil: { bottom: 0, height: StyleSheet.hairlineWidth * 2, left: 0, position: 'absolute', right: 0 },
});
