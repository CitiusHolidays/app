import { useToday } from '@citius/core/clock';
import { Icon, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Meter } from '@/components/shapes';
import { Orb, useFieldStatus } from '@/features/field-sync/status-layer';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { busMeter } from '@/features/headcount/roster-groups';
import { useDockedHeight } from '@/lib/bottom-chrome';

import { dayPlan } from './day-plan';
import { useTrips } from './trips-context';
import { useTodayCount } from './use-today-count';

/**
 * The tab accessory (board pick 01): a capsule docked over the tab bar with the next departure and
 * the count, "Bus 07:30 · 9/14 here", one tap from Headcount. On iOS 26 it is the system's own
 * bottom accessory, on every tab; elsewhere it floats over Today's tab bar. While the phone cannot
 * reach the office, its glyph becomes the orb (pick 06) and it says so.
 */

/** iOS 26 and later draw the accessory natively, in liquid glass. */
export const NATIVE_ACCESSORY = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;
export const ACCESSORY_HEIGHT = 56;
/**
 * From the bottom inset to the top of the tab bar, for the floating capsule. iOS before 26 has the
 * 49pt bar; Android's bar is 80dp. Check on devices: the Phase 3 device run confirms both.
 */
export const TAB_BAR_TOP = Platform.OS === 'ios' ? 49 : 80;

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
  if (!pack || !count || nobodyTravelling(pack.roster)) return null;
  const plan = dayPlan(pack, today);
  const figure = count.everyone ? `All ${count.expected} here` : `${count.present}/${count.expected} here`;
  return {
    answer: count.answer,
    meter: busMeter(count.present, count.expected),
    orb: orb?.kind ?? null,
    subtitle: orb ? `${orb.label} · ${figure}` : `${figure} · ${count.stopLabel}`,
    title: plan.time ? `${pack.batches.length > 0 ? 'Bus' : 'Next'} ${plan.time}` : count.stopLabel,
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


/** Everywhere else: the same capsule floating over Today's tab bar. */
export function FloatingAccessory({ bottom, words }: { bottom: number; words: AccessoryWords }) {
  const theme = useAppTheme();
  useDockedHeight('tab-accessory', ACCESSORY_HEIGHT + space.sm, true);
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom, paddingHorizontal: theme.frame }]}>
      <Animated.View
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(150)}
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
