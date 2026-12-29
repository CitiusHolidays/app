import { useToday } from '@citius/core/clock';
import { EASE_OUT, Icon, motion, NightPoster, PressableScale, space, SwapText, Text, Ticker, useAppTheme, useOneLine } from '@citius/ui';
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Orb, useFieldStatus } from '@/features/field-sync/status-layer';
import { nobodyTravelling } from '@/features/headcount/headcount';
import { useDockedHeight } from '@/lib/bottom-chrome';
import { round } from '@/lib/round';

import { ACCESSORY_TEXT_CAP, accessoryHeight, accessoryLines, BAR, END_PAD, fitBar, NO_GLYPH_PAD } from './accessory-metrics';
import type { BarWords } from './plan-groups';
import { tripStage, usePlanBar } from './today-plan';
import { useTrips } from './trips-context';
import { useTodayCount } from './use-today-count';

/**
 * The tab accessory: a capsule docked over the tab bar with the soonest time, whose it is, and the
 * count: "10:15 for K01 and K03", "97/126 here · Gondola base", one tap from Headcount. It says the
 * same on every tab. On iOS 26 it is the system's own bottom accessory; elsewhere it floats over
 * Today's tab bar. While the phone cannot reach the office, its picture becomes the orb and it says so.
 */

export interface AccessoryWords {
  /** The count, "9/14 here" or "All 14 here": it rolls as travellers are marked. */
  figure: string;
  /** Beside the count: the connection before it, or the stop after it; null for the count alone. */
  note: { before: boolean; text: string } | null;
  orb: 'offline' | 'connecting' | null;
  /** What a screen reader hears: every name, and the place. */
  spoken: string;
  title: BarTitle;
}

/** The title: a time and what follows it, or the stop's name alone when no time is left today. */
export interface BarTitle {
  /** `rest` is names, which must be whole; a place or a stop may be cut. */
  named: boolean;
  rest: string;
  /** The names as a number, when there is one. */
  short: string | null;
  time: string | null;
}

function titleOf(bar: BarWords | null, stop: string): BarTitle {
  if (!bar) return { named: false, rest: stop, short: null, time: null };
  // "Next 10:15": the app cannot tell what is at that time.
  if (bar.rest === null) return { named: false, rest: bar.title, short: null, time: null };
  return { named: bar.named, rest: bar.rest, short: bar.restShort, time: bar.time };
}

/** What the accessory says for the trip on show, or null when there is nobody to count now. */
export function useAccessoryWords(): AccessoryWords | null {
  const { pack, selected } = useTrips('pack', 'selected');
  const today = useToday();
  const count = useTodayCount(pack, selected?.id ?? null);
  const { orb } = useFieldStatus();
  const bar = usePlanBar(pack);
  if (!pack || !count || nobodyTravelling(pack.roster) || tripStage(pack, today) !== 'underway') return null;
  const figure = count.everyone ? `All ${count.expected} here` : `${count.present}/${count.expected} here`;
  // Without a time the title is the stop, so the line under it does not repeat it.
  const note = orb ? { before: true, text: orb.label } : bar ? { before: false, text: count.stopLabel } : null;
  const under = note ? (note.before ? `${note.text} · ${figure}` : `${figure} · ${note.text}`) : figure;
  return { figure, note, orb: orb?.kind ?? null, spoken: `${bar?.spoken ?? count.stopLabel}. ${under}`, title: titleOf(bar, count.stopLabel) };
}

/**
 * The count, rolling in place as travellers are marked (`Ticker`, `frequent`: tapped all day). The
 * capsule's height is fixed, so the figure stops growing at the accessory's text cap and keeps to
 * one line at its full width: the stop or the connection beside it is cut short first.
 */
function Figure({ value }: { value: string }) {
  const oneLine = useOneLine('body');
  return <Ticker accessible={false} maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} preset="frequent" style={oneLine} tone="quiet" value={value} variant="secondary" wrap={false} />;
}

/**
 * The line under the title (F4): the count rolls (`Figure`), and the stop or the connection beside
 * it swaps in with a 4 pt rise. Reduced motion: both cross-fade in place. Silent to screen readers;
 * the capsule reads the line.
 */
function Subtitle({ words: { note: said, ...words }, withNote }: { withNote: boolean; words: AccessoryWords }) {
  const oneLine = useOneLine('body');
  // Without room for the whole word the orb says it alone (`fitBar`).
  const shown = withNote ? said : null;
  const figure = <Figure value={words.figure} />;
  const note = shown ? (
    <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} style={styles.note} tabular testID="bar-note" textStyle={oneLine} tone="quiet" variant="secondary">
      {shown.text}
    </SwapText>
  ) : null;
  const dot = (
    <Text maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} style={oneLine} tone="quiet" variant="secondary">
      {' · '}
    </Text>
  );
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.subtitle}>
      {shown?.before ? note : figure}
      {shown ? dot : null}
      {shown?.before ? figure : note}
    </View>
  );
}

/** The figure (or the connection) at the end of the one-line capsule, capped like its title. */
function EndWords({ words }: { words: AccessoryWords }) {
  const oneLine = useOneLine('body');
  if (words.note?.before) {
    return (
      <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} tabular textStyle={oneLine} tone="quiet" variant="secondary">
        {words.note.text}
      </SwapText>
    );
  }
  return <Figure value={words.figure} />;
}

/** Before the phone has laid the words out, their width by the average letter of the title's face. */
const LETTER = 0.52;

/** A run of words to measure: the title's face, or the smaller one of the line under it. */
interface Way {
  small: boolean;
  text: string;
}
const keyOf = ({ small, text }: Way) => `${small ? 'small' : 'title'} ${text}`;

/**
 * The connection's words as short as they may be cut: "Offline", or "Offline…" of "Offline · 3
 * waiting". On the second line the count stands beside them, as wide with any figures (they are tabular).
 */
function statusWays({ figure, note, orb }: AccessoryWords): { end: Way; under: Way } | null {
  if (!orb || !note) return null;
  const word = note.text.split(' · ')[0]!;
  const least = word === note.text ? word : `${word}…`;
  return { end: { small: true, text: least }, under: { small: true, text: `${least} · ${figure.replace(/\d/g, '0')}` } };
}

/** What the bar's words need, measured: each way of saying them lies unseen on one line. */
function useBarFit(words: AccessoryWords, oneLine: boolean) {
  const { title } = words;
  const { type } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, ACCESSORY_TEXT_CAP);
  const [bar, setBar] = useState(0);
  const [end, setEnd] = useState(0);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  // The bar's own gaps, and a rolling count's whole-pixel figures, are a point or so wider than one run of text.
  const widthOf = (way: Way) => (measured[`${scale} ${keyOf(way)}`] ?? way.text.length * LETTER * (way.small ? type.secondary : type.rowTitle).fontSize * scale) + (way.small ? 4 : 2);
  const measure = (way: Way) => (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    const key = `${scale} ${keyOf(way)}`;
    setMeasured((known) => (known[key] === width ? known : { ...known, [key]: width }));
  };
  const say = (rest: string | null): Way => ({ small: false, text: [title.time, rest].filter(Boolean).join(' ') });
  const status = statusWays(words);
  // A place may be cut, so of its title only the time must be whole.
  const full = say(title.named ? title.rest : null);
  const short = title.short === null ? null : say(title.short);
  const fit = fitBar(
    bar,
    { full: full.text ? widthOf(full) : 0, named: title.named, short: short && widthOf(short) },
    oneLine ? { droppable: true, width: end } : { droppable: false, width: BAR.go },
    status && { end: widthOf(status.end), under: widthOf(status.under) }
  );
  const ways = [...(title.named || (status && full.text) ? [full] : []), ...(short ? [short] : []), ...(status ? [status.end, status.under] : [])];
  return { fit, measure, onBar: (event: LayoutChangeEvent) => setBar(event.nativeEvent.layout.width), onEnd: (event: LayoutChangeEvent) => setEnd(event.nativeEvent.layout.width), ways };
}

/** The words the bar chooses between, unseen, each as wide as it wants to be. */
function Ways({ measure, ways }: { measure: (way: Way) => (event: LayoutChangeEvent) => void; ways: readonly Way[] }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.ways}>
      {ways.map((way) => (
        <View key={keyOf(way)} onLayout={measure(way)} style={styles.way} testID={`bar-way ${way.text}`}>
          <Text maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} tabular variant={way.small ? 'secondary' : 'rowTitle'}>
            {way.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The time, never cut, then the names or the place. */
function Title({ short, title }: { short: boolean; title: BarTitle }) {
  const rest = short && title.short !== null ? title.short : title.rest;
  return (
    <View style={styles.title}>
      {title.time ? (
        <SwapText maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} numberOfLines={1} style={styles.time} tabular variant="rowTitle">
          {title.time}
        </SwapText>
      ) : null}
      {/* Names that still find no room (the narrowest bar at the largest text) shrink; they are never cut. */}
      <SwapText adjustsFontSizeToFit={title.named} maxFontSizeMultiplier={ACCESSORY_TEXT_CAP} minimumFontScale={0.6} numberOfLines={1} style={styles.rest} tabular variant="rowTitle">
        {rest}
      </SwapText>
    </View>
  );
}

/** The trip's night sky as a thumbnail, with the bus, or the orb while offline. */
function Glyph({ orb }: { orb: AccessoryWords['orb'] }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.glyph, { backgroundColor: theme.color.panel, borderRadius: theme.radius.small }]} testID="bar-picture">
      {orb ? <Orb kind={orb} size={18} /> : <NightPoster planes={0} />}
      {orb ? null : <Icon color={theme.color.onNavy} ios="bus.fill" md="directions_bus" size={17} />}
    </View>
  );
}

/** Where the capsule goes, as a round button in the main action's colour: Headcount's people, or Today. */
function Go({ toToday }: { toToday: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.go, { backgroundColor: theme.color.action }]}>
      <Icon color={theme.color.onAction} ios={toToday ? 'sun.max' : 'person.2.fill'} md={toToday ? 'today' : 'group'} size={17} />
    </View>
  );
}

/**
 * The accessory's content: picture, words and button; the whole capsule opens Headcount. It stays
 * on screen, so like the tab bar's labels its text stops growing at `ACCESSORY_TEXT_CAP`. The
 * floating capsule keeps two lines and grows with them; the system's own is a fixed height, so from
 * a large text size, or beside a shrunk tab bar (`compact`), it keeps to one: the title, then the
 * count. The capsule's spoken label always says everything.
 *
 * When only a number of coaches fits and the page under it is not Today, a tap opens Today, which
 * names them.
 */
export function AccessoryContent({ compact, native = false, words }: { compact: boolean; native?: boolean; words: AccessoryWords }) {
  const { fontScale } = useWindowDimensions();
  const pathname = usePathname();
  const oneLine = compact || (native && accessoryLines(fontScale) === 1);
  const { fit, measure, onBar, onEnd, ways } = useBarFit(words, oneLine);
  const toToday = fit.short && pathname !== '/';
  return (
    <PressableScale
      accessibilityHint={toToday ? 'Opens Today' : 'Opens Headcount'}
      accessibilityLabel={words.spoken}
      accessibilityRole="button"
      onPress={() => (toToday ? router.navigate('/') : router.push('/headcount'))}
    >
      <View onLayout={onBar} style={styles.content} testID="bar-content">
        <Ways measure={measure} ways={ways} />
        {fit.glyph ? <Glyph orb={words.orb} /> : null}
        <View style={[styles.words, fit.glyph ? null : styles.wordsFirst, oneLine && !fit.end ? styles.wordsLast : null]}>
          <Title short={fit.short} title={words.title} />
          {oneLine ? null : <Subtitle withNote={fit.note} words={words} />}
        </View>
        {oneLine ? (
          <View onLayout={onEnd} style={fit.end ? styles.end : styles.endAway} testID="bar-end">
            <EndWords words={words} />
          </View>
        ) : (
          <Go toToday={toToday} />
        )}
      </View>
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
  const { fontScale } = useWindowDimensions();
  const height = accessoryHeight(fontScale);
  useDockedHeight(height + space.sm, true);
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom, paddingHorizontal: theme.frame }]}>
      <Animated.View
        entering={ACCESSORY_IN}
        exiting={ACCESSORY_OUT}
        style={[
          styles.capsule,
          { backgroundColor: theme.color.bar, borderRadius: theme.radius.pill, boxShadow: theme.elevation.float, height },
        ]}
      >
        <AccessoryContent compact={false} words={words} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: { justifyContent: 'center', maxWidth: 480, width: '100%' },
  content: { alignItems: 'center', flexDirection: 'row', gap: BAR.gap, minHeight: 44, paddingLeft: BAR.left, paddingRight: BAR.right },
  dock: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  end: { flexShrink: 1, paddingRight: END_PAD },
  // Out of the row but still measured, so it can come back when the bar grows.
  endAway: { opacity: 0, paddingRight: END_PAD, position: 'absolute' },
  glyph: { alignItems: 'center', height: BAR.glyph, justifyContent: 'center', overflow: 'hidden', width: BAR.glyph },
  go: { ...round(BAR.go), alignItems: 'center', justifyContent: 'center' },
  note: { flexShrink: 1 },
  rest: { flexShrink: 1 },
  subtitle: { alignItems: 'center', flexDirection: 'row' },
  time: { flexShrink: 0 },
  title: { columnGap: 5, flexDirection: 'row' },
  way: { alignSelf: 'flex-start' },
  // Wider than any phone, so each way of saying the title lies on one line at its own width.
  ways: { height: 0, left: 0, opacity: 0, overflow: 'hidden', position: 'absolute', top: 0, width: 2000 },
  words: { flex: 1 },
  // Without the picture the words keep clear of the capsule's round end.
  wordsFirst: { paddingLeft: NO_GLYPH_PAD },
  // With nothing after them they are what ends the bar.
  wordsLast: { paddingRight: END_PAD },
});
