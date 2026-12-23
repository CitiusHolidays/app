import { useClock, useToday } from '@citius/core/clock';
import { EASE_OUT, Icon, motion, NightPoster, PressableScale, space, SwapText, Text, ThemeProvider, Ticker, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Orb, useFieldStatus } from '@/features/field-sync/status-layer';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { useDockedHeight } from '@/lib/bottom-chrome';
import { round } from '@/lib/round';
import { barTheme } from '@/lib/theme';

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
    note,
    orb: orb?.kind ?? null,
    subtitle: note ? (note.before ? `${note.text} · ${figure}` : `${figure} · ${note.text}`) : figure,
    title: time ? `${pack.batches.length > 0 ? 'Bus' : 'Next'} ${time}` : count.stopLabel,
  };
}

/**
 * The count, rolling in place as travellers are marked (`Ticker`, `frequent`: tapped all day). The
 * capsule's height is fixed, so the figure stops growing at the accessory's text cap and keeps to
 * one line at its full width: the stop or the connection beside it is cut short first.
 */
function Figure({ words }: { words: AccessoryWords }) {
  return <Ticker accessible={false} maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} preset="frequent" tone="quiet" value={words.figure} variant="secondary" wrap={false} />;
}

/**
 * The line under the title (F4): the count rolls (`Figure`), and the stop or the connection beside
 * it swaps in with a 4 pt rise. Reduced motion: both cross-fade in place. Silent to screen readers;
 * the capsule reads the line.
 */
function Subtitle({ words }: { words: AccessoryWords }) {
  const figure = <Figure words={words} />;
  const note = words.note ? (
    <SwapText numberOfLines={1} style={styles.note} tabular tone="quiet" variant="secondary">
      {words.note.text}
    </SwapText>
  ) : null;
  const dot = (
    <Text tone="quiet" variant="secondary">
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

/** The figure (or the connection) at the end of the one-line capsule, capped like its title. */
function EndWords({ words }: { words: AccessoryWords }) {
  if (words.note?.before) {
    return (
      <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} style={styles.end} tabular tone="quiet" variant="secondary">
        {words.note.text}
      </SwapText>
    );
  }
  return <Figure words={words} />;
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
  const bar = useMemo(() => barTheme(theme), [theme]);
  return (
    <ThemeProvider theme={bar}>
      <PressableScale
        accessibilityHint="Opens Headcount"
        accessibilityLabel={`${words.title}. ${words.subtitle}`}
        accessibilityRole="button"
        onPress={() => router.push('/headcount')}
        style={styles.content}
      >
        {/* The trip's night poster as a thumbnail (Direction A), with the bus, or the orb while offline. */}
        <View style={[styles.glyph, { backgroundColor: theme.color.panel, borderRadius: theme.radius.small }]}>
          {words.orb ? <Orb kind={words.orb} size={18} /> : <NightPoster planes={0} />}
          {words.orb ? null : <Icon color={theme.color.onGlass} ios="bus.fill" md="directions_bus" size={17} />}
        </View>
        <View style={styles.words}>
          <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} tabular variant="rowTitle">
            {words.title}
          </SwapText>
          {oneLine ? null : <Subtitle words={words} />}
        </View>
        {oneLine ? (
          <EndWords words={words} />
        ) : (
          // Where the capsule goes: Headcount's people, as a round button in the main action's colour.
          <View style={[styles.go, { backgroundColor: theme.color.action }]}>
            <Icon color={theme.color.onAction} ios="person.2.fill" md="group" size={17} />
          </View>
        )}
      </PressableScale>
    </ThemeProvider>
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
          { backgroundColor: theme.color.bar, borderRadius: theme.radius.pill, boxShadow: theme.elevation.float },
        ]}
      >
        <AccessoryContent compact={false} words={words} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: { height: ACCESSORY_HEIGHT, justifyContent: 'center', maxWidth: 480, width: '100%' },
  content: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 44, paddingLeft: space.sm, paddingRight: space.sm },
  dock: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  end: { flexShrink: 1 },
  glyph: { alignItems: 'center', height: 36, justifyContent: 'center', overflow: 'hidden', width: 36 },
  go: { ...round(38), alignItems: 'center', justifyContent: 'center' },
  note: { flexShrink: 1 },
  subtitle: { alignItems: 'center', flexDirection: 'row' },
  words: { flex: 1 },
});
