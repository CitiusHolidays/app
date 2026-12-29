import { baselineDrop, Icon, space, Text, textScale, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

/** The card's label row: what is counted where, and the group glyph. At large text the label wraps. */
export function CountLabel({ text }: { text: string }) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <View style={styles.label}>
      <Text numberOfLines={large ? undefined : 1} style={styles.shrink} tone="quiet" variant="label">
        {text}
      </Text>
      <Icon color={theme.color.quiet} ios="person.3" md="groups" size={18} />
    </View>
  );
}

/**
 * How far words beside the large number go up to sit on its baseline: both are laid out bottom to
 * bottom and the words are raised by the difference in their baselines (Yoga's own baseline does
 * not reach through the ticker's rolling views).
 */
function useWordsRaise() {
  const { figure, secondary: words } = useAppTheme().type;
  const { fontScale } = useWindowDimensions();
  const figureScale = textScale(fontScale, figure.maxFontSizeMultiplier);
  const wordsScale = textScale(fontScale, words.maxFontSizeMultiplier);
  return Math.max(
    0,
    Math.round(baselineDrop('figure', figure.fontSize * figureScale, figure.lineHeight * figureScale) - baselineDrop('sans', words.fontSize * wordsScale, words.lineHeight * wordsScale))
  );
}

/**
 * "of 42 have seen it" beside the number, in body text (mockup A), on its baseline. `figure` is the
 * number's height: words that start at or under its foot have wrapped to a line of their own, and
 * need no raising there.
 */
export function AnswerWords({ figure, text }: { figure: number; text: string }) {
  const beside = useWordsRaise();
  const [top, setTop] = useState(0);
  const raise = figure > 0 && top >= figure ? 0 : beside;
  return (
    <Text onLayout={(event: LayoutChangeEvent) => setTop(event.nativeEvent.layout.y)} style={{ paddingBottom: raise }} tabular testID="count-words" tone="quiet" variant="secondary">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
});
