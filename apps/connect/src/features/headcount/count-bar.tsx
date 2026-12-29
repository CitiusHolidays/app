import { face, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

import type { BarWords } from './bar-words';

export const BAR_HEIGHT = 60;
/** The bar stays over the names, so it grows less than they do. */
const TITLE_GROWTH = 1.6;
const TEXT_GROWTH = 1.45;

/** The trip's count at the foot of the screen, and Undo for the last thing done. */
export function CountBar({ onUndo, words }: { onUndo: (() => void) | null; words: BarWords }) {
  const theme = useAppTheme();
  const lines = useLargeText() ? undefined : 1;
  return (
    <View style={[styles.bar, { backgroundColor: theme.color.bar, borderRadius: BAR_HEIGHT / 2, boxShadow: theme.elevation.float }]} testID="count-bar">
      <View accessibilityLabel={`${words.title}. ${words.text}`} accessibilityLiveRegion="polite" accessible style={styles.words}>
        <Text maxFontSizeMultiplier={TITLE_GROWTH} numberOfLines={lines} tabular variant="rowTitle">
          {words.title}
        </Text>
        <Text maxFontSizeMultiplier={TEXT_GROWTH} numberOfLines={lines} tabular tone="quiet" variant="secondary">
          {words.text}
        </Text>
      </View>
      {onUndo ? (
        <PressableScale accessibilityLabel="Undo" accessibilityRole="button" onPress={onUndo} style={[styles.undo, { backgroundColor: theme.color.fill, borderRadius: UNDO / 2 }]}>
          <Text maxFontSizeMultiplier={TITLE_GROWTH} style={face(theme, 'semibold')} tone="chosen" variant="secondary">
            Undo
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const UNDO = 48;
const styles = StyleSheet.create({
  bar: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', minHeight: BAR_HEIGHT, paddingLeft: 22, paddingRight: 6, paddingVertical: 6 },
  undo: { alignItems: 'center', justifyContent: 'center', minHeight: UNDO, paddingHorizontal: space.lg + 4 },
  words: { flex: 1 },
});
