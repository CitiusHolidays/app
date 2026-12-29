import { face, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { type ComponentRef, type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLargeText } from '@/lib/large-text';

import type { BarWords } from './bar-words';
import { AT_BAR, type ReaderPlace, useReached } from './reader-place';

export const BAR_HEIGHT = 60;
/** Between the list and the bar, and between the bar and the screen's foot when nothing is under it. */
export const BAR_GAP = 12;
/** The bar stays over the names, so it grows less than they do. */
const TITLE_GROWTH = 1.6;
const TEXT_GROWTH = 1.45;

/**
 * The trip's count at the foot of the screen, and Undo for the last thing done. `whole` words take the
 * lines they need at any width; whoever shows them speaks them. `first` is heard before the words.
 */
export function CountBar({ first, onUndo, reader, whole = false, words }: { first: string | null; onUndo: (() => void) | null; reader: ReaderPlace; whole?: boolean; words: BarWords }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const place = useReached<ComponentRef<typeof View>>(reader, AT_BAR);
  const lines = large || whole ? undefined : 1;
  return (
    <View style={[styles.bar, { backgroundColor: theme.color.bar, borderRadius: BAR_HEIGHT / 2, boxShadow: theme.elevation.float }]} testID="count-bar">
      <View accessibilityLabel={`${first ? `${first}. ` : ''}${words.title}. ${words.text}`} accessibilityLiveRegion={whole ? 'none' : 'polite'} accessible ref={place} style={styles.words}>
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

/**
 * The bar's room under the list. A bar that is there for a few seconds only (`passing`) keeps the
 * room of the one before it, or none, and grows up over the list's foot: the names share the list's
 * height, so they would all move if it changed. What it covers is back when it goes.
 */
export function BarRoom({ children, passing }: { children: ReactNode; passing: boolean }) {
  const [height, setHeight] = useState(0);
  return (
    <View
      onLayout={({ nativeEvent }) => {
        if (!passing) setHeight(nativeEvent.layout.height);
      }}
      pointerEvents="box-none"
      style={passing ? { height } : null}
      testID="bar-room"
    >
      {children ? <View style={passing ? styles.over : styles.under}>{children}</View> : null}
    </View>
  );
}

const UNDO = 48;
const styles = StyleSheet.create({
  bar: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', minHeight: BAR_HEIGHT, paddingLeft: 22, paddingRight: 6, paddingVertical: 6 },
  over: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  under: { paddingTop: BAR_GAP },
  undo: { alignItems: 'center', justifyContent: 'center', minHeight: UNDO, paddingHorizontal: space.lg + 4 },
  words: { flex: 1 },
});
