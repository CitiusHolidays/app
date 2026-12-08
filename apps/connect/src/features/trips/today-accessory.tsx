import { useClock, useToday } from '@citius/core/clock';
import { EASE_OUT, Icon, motion, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Meter } from '@/components/shapes';
import { Orb, useFieldStatus } from '@/features/field-sync/status-layer';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { busMeter } from '@/features/headcount/roster-groups';
import { useDockedHeight } from '@/lib/bottom-chrome';

import { ACCESSORY_HEIGHT } from './accessory-metrics';
import { dayPlan, upcomingTime } from './day-plan';
import { useTrips } from './trips-context';
import { useTodayCount } from './use-today-count';

/**
 * The tab accessory (board pick 01): a capsule docked over the tab bar with the next departure and
 * the count, "Bus 07:30 · 9/14 here", one tap from Headcount. On iOS 26 it is the system's own
 * bottom accessory, on every tab; elsewhere it floats over Today's tab bar. While the phone cannot
 * reach the office, its glyph becomes the orb (pick 06) and it says so.
 */

export interface AccessoryWords {
  answer: string;
  meter: ReturnType<typeof busMeter>;
  orb: 'offline' | 'connecting' | null;
  subtitle: string;
  title: string;
}

/** What the accessory says for the trip on show, or null when there is nothing to count yet. */
export function useAccessoryWords(): AccessoryWords | null {
  const { pack, selected } = useTrips('pack', 'selected');
  const today = useToday();
  const count = useTodayCount(pack, selected?.id ?? null);
  const { orb } = useFieldStatus();
  const plan = pack ? dayPlan(pack, today) : null;
  // The next departure still ahead; once the day's last has gone, the capsule names the stop.
  const time = useClock('minute', (now) => (plan ? upcomingTime(plan.times, now) : null));
  if (!pack || !count || nobodyTravelling(pack.roster)) return null;
  const figure = count.everyone ? `All ${count.expected} here` : `${count.present}/${count.expected} here`;
  return {
    answer: count.answer,
    meter: busMeter(count.present, count.expected),
    orb: orb?.kind ?? null,
    // Without a time the title is the stop, so the line under it does not repeat it.
    subtitle: orb ? `${orb.label} · ${figure}` : time ? `${figure} · ${count.stopLabel}` : figure,
    title: time ? `${pack.batches.length > 0 ? 'Bus' : 'Next'} ${time}` : count.stopLabel,
  };
}

/** The accessory's content: glyph, words and meter; the whole capsule opens Headcount. */
export function AccessoryContent({ compact, words }: { compact: boolean; words: AccessoryWords }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityHint="Opens Headcount"
      accessibilityLabel={`${words.title}. ${words.subtitle}`}
      accessibilityRole="button"
      onPress={() => router.push('/headcount')}
      style={styles.content}
    >
      {words.orb ? (
        <View style={[styles.glyph, { backgroundColor: theme.color.dark }]}>
          <Orb kind={words.orb} size={18} />
        </View>
      ) : (
        <View style={[styles.glyph, { backgroundColor: theme.color.accentSoft }]}>
          <Icon color={theme.color.accent} ios="bus.fill" md="directions_bus" size={16} />
        </View>
      )}
      <View style={styles.words}>
        <Text numberOfLines={1} tabular variant="bodyStrong">
          {words.title}
        </Text>
        {compact ? null : (
          <Text numberOfLines={1} tabular tone="muted" variant="meta">
            {words.subtitle}
          </Text>
        )}
      </View>
      {compact ? (
        <Text tabular tone="muted" variant="meta">
          {words.subtitle.split(' · ')[0]}
        </Text>
      ) : (
        <Meter meter={words.meter} />
      )}
    </PressableScale>
  );
}

/**
 * The accessory showing and hiding with Today's tab (I25): tens of times a day, so a quick fade and
 * no travel, 150 in and 100 out. Opacity only, so the same under reduced motion.
 */
const ACCESSORY_IN = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const ACCESSORY_OUT = FadeOut.duration(motion.swapOut).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/** Everywhere else: the same capsule floating over Today's tab bar. */
export function FloatingAccessory({ bottom, words }: { bottom: number; words: AccessoryWords }) {
  const theme = useAppTheme();
  useDockedHeight(ACCESSORY_HEIGHT + space.sm, true);
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom, paddingHorizontal: theme.frame }]}>
      <Animated.View
        entering={ACCESSORY_IN}
        exiting={ACCESSORY_OUT}
        style={[
          styles.capsule,
          {
            backgroundColor: theme.color.card,
            borderColor: theme.color.border,
            borderRadius: theme.radius.chip,
            boxShadow: `0 8px 24px ${theme.color.lift}`,
          },
        ]}
      >
        <AccessoryContent compact={false} words={words} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: { borderWidth: StyleSheet.hairlineWidth, height: ACCESSORY_HEIGHT, justifyContent: 'center', maxWidth: 480, width: '100%' },
  content: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 44, paddingLeft: space.sm, paddingRight: space.lg },
  dock: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  glyph: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  words: { flex: 1 },
});
