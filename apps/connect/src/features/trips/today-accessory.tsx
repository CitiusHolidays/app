import { useClock, useToday } from '@citius/core/clock';
import { EASE_OUT, Icon, motion, PressableScale, space, SwapText, Text, Ticker, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Meter } from '@/components/shapes';
import { Orb, useFieldStatus } from '@/features/field-sync/status-layer';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { busMeter } from '@/features/headcount/roster-groups';
import { useDockedHeight } from '@/lib/bottom-chrome';

import { ACCESSORY_HEIGHT, accessoryLines, ACCESSORY_TEXT_CAP } from './accessory-metrics';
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
  /** The count, "9/14 here" or "All 14 here": it rolls as travellers are marked. */
  figure: string;
  meter: ReturnType<typeof busMeter>;
  /** Beside the count: the connection before it, or the stop after it; null for the count alone. */
  note: { before: boolean; text: string } | null;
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
  // Without a time the title is the stop, so the line under it does not repeat it.
  const note = orb ? { before: true, text: orb.label } : time ? { before: false, text: count.stopLabel } : null;
  return {
    answer: count.answer,
    figure,
    meter: busMeter(count.present, count.expected),
    note,
    orb: orb?.kind ?? null,
    subtitle: note ? (note.before ? `${note.text} · ${figure}` : `${figure} · ${note.text}`) : figure,
    title: time ? `${pack.batches.length > 0 ? 'Bus' : 'Next'} ${time}` : count.stopLabel,
  };
}

/**
 * The line under the title (F4): the count rolls in place as travellers are marked (`Ticker`,
 * `frequent`: tapped all day), and the stop or the connection beside it swaps in with a 4 pt rise.
 * Reduced motion: both cross-fade in place. Silent to screen readers; the capsule reads the line.
 */
function Subtitle({ words }: { words: AccessoryWords }) {
  const figure = <Ticker accessible={false} preset="frequent" tone="muted" value={words.figure} variant="meta" />;
  const note = words.note ? (
    <SwapText numberOfLines={1} style={styles.note} tabular tone="muted" variant="meta">
      {words.note.text}
    </SwapText>
  ) : null;
  const dot = (
    <Text tone="muted" variant="meta">
      {' · '}
    </Text>
  );
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.subtitle}>
      {words.note?.before ? note : figure}
      {words.note ? dot : null}
      {words.note?.before ? figure : note}
    </View>
  );
}

/**
 * The figure (or the connection) at the end of the one-line capsule. Up to the accessory's text cap
 * it rolls (`Ticker`); past it the text would outgrow the capsule's fixed height, so it is capped
 * there and swaps in place instead (`Ticker` has no cap of its own).
 */
function EndWords({ fontScale, words }: { fontScale: number; words: AccessoryWords }) {
  if (words.note?.before) {
    return (
      <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} style={styles.end} tabular tone="muted" variant="meta">
        {words.note.text}
      </SwapText>
    );
  }
  if (fontScale > ACCESSORY_TEXT_CAP) {
    return (
      <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} style={styles.end} tabular tone="muted" variant="meta">
        {words.figure}
      </SwapText>
    );
  }
  return <Ticker accessible={false} preset="frequent" tone="muted" value={words.figure} variant="meta" />;
}

/**
 * The accessory's content: glyph, words and meter; the whole capsule opens Headcount. Its height is
 * fixed (the system's own accessory on iOS 26, the floating capsule elsewhere), so like the tab
 * bar's labels its text stops growing at `ACCESSORY_TEXT_CAP`, and from a large text size it keeps
 * to one line: the title, then the count. The capsule's spoken label always says everything.
 */
export function AccessoryContent({ compact, words }: { compact: boolean; words: AccessoryWords }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const oneLine = compact || accessoryLines(fontScale) === 1;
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
        <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} tabular variant="bodyStrong">
          {words.title}
        </SwapText>
        {oneLine ? null : <Subtitle words={words} />}
      </View>
      {oneLine ? <EndWords fontScale={fontScale} words={words} /> : <Meter meter={words.meter} />}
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
  end: { flexShrink: 1 },
  glyph: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  note: { flexShrink: 1 },
  subtitle: { alignItems: 'center', flexDirection: 'row' },
  words: { flex: 1 },
});
