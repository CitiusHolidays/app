import type { TripSummary } from '@citius/backend/customer';
import { capTop, face, PlaneGlyph, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useOneLine, wholeWord } from '@/components/one-line';
import { tripTimingText } from '@/features/trips/card-text';
import { windowDates, windowTiming } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { DayWindows } from './day-windows';
import { nameStyle } from './name-style';
import { nextName } from './next-name';
import { NAME_SCALE, nameSize, windowSizes } from './sizes';

/** The room a trip's day in words takes beside its little windows, and the space between them. */
const DAY_WORDS = 116;
/** The orange plane beside a name under way, for a name of 48. */
const PLANE = 19;

/**
 * The words under a window, in the place they always have: `name` in the title face, as large as
 * it fits, then the lines under it. `live` puts Citius's orange plane beside it.
 */
export function WindowWords({ children, live = false, name }: { children?: ReactNode; live?: boolean; name: string }) {
  const theme = useAppTheme();
  const { fontScale, height, width } = useWindowDimensions();
  const large = useLargeText();
  const sizes = windowSizes({ height, large, width });
  const room = width - theme.frame * 2;
  const plane = live && !large ? PLANE * 2 : 0;
  const { lines, size } = nameSize(name, room, fontScale, plane);
  const scale = Math.min(fontScale, NAME_SCALE);
  const type = nameStyle(theme, size, scale, lines);
  return (
    <View style={[styles.words, { marginLeft: theme.frame, marginTop: -sizes.words, width: room }]}>
      <View style={styles.name}>
        {/* Never cut: a name longer than two lines takes as many as it needs, and a word our own
            measure got wrong shrinks to its line rather than breaking. */}
        <Text {...wholeWord(name)} accessibilityRole="header" maxFontSizeMultiplier={NAME_SCALE} style={[styles.shrink, type]} variant="hero">
          {name}
        </Text>
        {plane ? <PlaneGlyph height={PLANE} style={{ marginTop: capTop(size, type.lineHeight) * scale + type.marginTop + space.xs }} /> : null}
      </View>
      <View style={[styles.facts, large && styles.factsLarge]}>{children}</View>
    </View>
  );
}

/** A trip's name, where it stands in time, and its dates. `beside`: another trip's name stands to the right of them. */
export function TripWords({ beside, now, trip }: { beside: boolean; now: number; trip: TripSummary }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { fontScale, height, width } = useWindowDimensions();
  const large = useLargeText();
  const lead = useOneLine('lead');
  const { live, stage } = tripTimingText(i18n, trip, now);
  const timing = windowTiming(i18n, stage.timing);
  const sizes = windowSizes({ height, large, width });
  const whole = width - theme.frame * 2;
  const short = beside && sizes.nextNamed ? sizes.pitch - space.sm : whole;
  return (
    <WindowWords live={live} name={trip.destination}>
      {timing ? (
        <View style={styles.timing}>
          <Text style={large ? null : lead} tone={live ? 'now' : 'ink'} variant="bodyStrong">
            {timing}
          </Text>
          {large ? null : <DayWindows room={short - DAY_WORDS} timing={stage.timing} />}
        </View>
      ) : null}
      <Text style={{ maxWidth: nameSize(trip.destination, whole, fontScale).lines === 2 ? short : whole }} tone="quiet" variant="secondary">
        {windowDates(i18n, trip, stage)}
      </Text>
    </WindowWords>
  );
}

/** The next trip under its own window at the screen's edge: its name, small and shortened to its place (`nextName`), and where it stands in time. A tap on them is a tap on its window, which says all of this. */
export function NextWords({ now, onPress, onPressIn, previous, trip }: { now: number; onPress: () => void; onPressIn: () => void; previous: string; trip: TripSummary }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { fontScale, height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: false, width });
  const room = width - sizes.pitch - theme.frame - NEXT_EDGE;
  const { stage } = tripTimingText(i18n, trip, now);
  const timing = windowTiming(i18n, stage.timing);
  // Beside a name on two lines it moves down, next to the dates.
  const before = nameSize(previous, width - theme.frame * 2, fontScale);
  const down = before.lines === 2 ? nameStyle(theme, before.size, 1, 2).lineHeight * 2 * Math.min(fontScale, NAME_SCALE) - space.sm : 0;
  const { name, size } = nextName(trip, room, Math.min(fontScale, NEXT_SCALE));
  return (
    <Pressable accessible={false} focusable={false} onPress={onPress} onPressIn={onPressIn} style={[styles.next, { left: theme.frame, top: sizes.height - sizes.words + space.sm + down, width: room }]}>
      <Text maxFontSizeMultiplier={NEXT_SCALE} numberOfLines={1} style={nameStyle(theme, size, Math.min(fontScale, NEXT_SCALE))} variant="hero">
        {name}
      </Text>
      {timing ? (
        <Text maxFontSizeMultiplier={1} numberOfLines={2} style={[styles.nextTiming, face(theme, 'semibold')]} variant="label">
          {timing}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** What the small name keeps clear of the screen's edge. */
const NEXT_EDGE = 6;

/** The small name's room does not grow with the text, so it hardly does; at the front it is full size. */
const NEXT_SCALE = 1.1;

const styles = StyleSheet.create({
  facts: { marginTop: 1 },
  factsLarge: { gap: space.sm, marginTop: space.sm },
  name: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  next: { position: 'absolute' },
  nextTiming: { marginTop: space.xs },
  shrink: { alignSelf: 'flex-start', flexShrink: 1 },
  timing: { alignItems: 'center', columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap', minHeight: 22 },
  words: { minHeight: 102, paddingBottom: space.sm + 1 },
});
