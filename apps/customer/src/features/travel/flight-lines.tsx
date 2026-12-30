import { face, space, Text, useAppTheme, WrappingTitle } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { WholeText } from '@/features/checklist/whole-text';

import type { FlightWords } from './words';

/** The orange dot and its word: what is today, or tonight. */
export function NowMark({ children }: { children: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.mark}>
      <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
      <Text style={face(theme, 'semibold')} tone="now" variant="secondary">
        {children}
      </Text>
    </View>
  );
}

/**
 * One flight: its time and number as figures, where it goes, then when it lands and the airline. Read
 * as one by a screen reader. A flight that has left is quiet in all its lines.
 */
export function FlightLines({ day, lead = false, left, taken, today = false, words }: { day?: string | null; /** The time as the card's hero. */ lead?: boolean; left: boolean; /** Room its card takes over a list's. */ taken?: number; today?: boolean; words: FlightWords }) {
  const theme = useAppTheme();
  const { section } = theme.type;
  const tone = left ? 'quiet' : 'ink';
  // Figures the size of a heading, growing as far as one.
  const small = { maxFontSizeMultiplier: section.maxFontSizeMultiplier, style: [styles.figure, { fontSize: section.fontSize, lineHeight: section.lineHeight }] };
  const hero = { style: styles.figure };
  return (
    <View accessibilityLabel={[day, words.time, words.number, words.route, words.meta].filter(Boolean).join(', ')} accessible style={styles.lines}>
      {day ? (
        today && !left ? (
          <NowMark>{day}</NowMark>
        ) : (
          <WholeText taken={taken} tone="quiet" variant="secondary">
            {day}
          </WholeText>
        )
      ) : null}
      <View style={styles.figures}>
        {words.time ? (
          <Text {...(lead ? hero : small)} tabular tone={tone} variant="figure">
            {words.time}
          </Text>
        ) : null}
        {words.number ? (
          <Text {...(lead && !words.time ? hero : small)} tabular tone={tone} variant="figure">
            {words.number}
          </Text>
        ) : null}
      </View>
      {words.route ? <WrappingTitle tone={tone}>{words.route}</WrappingTitle> : null}
      {words.meta ? (
        <WholeText taken={taken} tone="quiet" variant="secondary">
          {words.meta}
        </WholeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { borderRadius: space.xs, height: 8, width: 8 },
  figure: { flexShrink: 1 },
  figures: { alignItems: 'baseline', columnGap: space.md, flexDirection: 'row', flexWrap: 'wrap' },
  lines: { gap: 2 },
  mark: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
