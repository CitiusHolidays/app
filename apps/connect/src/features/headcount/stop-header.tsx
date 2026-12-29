import { face, Icon, PressableScale, RoundButton, space, Text, useAppTheme } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import type { HeadcountLine } from '@/features/trips/plan-groups';

import { titleStep } from './headcount-layout';
import { Measured } from './measured';

/** The chevron after the name, with its gap. */
const CHEVRON = 23;
/** Android can draw a serif a little wider than it measures. */
const SLACK = 4;
/** The time stays on one row at the largest text on most phones. */
const LINE_GROWTH = 2;

/**
 * The stop's name, and under it the next time and whose it is. Tapping it opens the stops. In a name
 * search (`oneRow`) the time keeps to one row, and is left out when it would not fit.
 */
export function StopTitle({
  line,
  onPress,
  oneRow = false,
  stop,
  style,
}: {
  line: HeadcountLine | null;
  onPress?: () => void;
  oneRow?: boolean;
  stop: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const [room, setRoom] = useState(0);
  const [nameWidth, setNameWidth] = useState(0);
  const [lineWidth, setLineWidth] = useState(0);
  const { fontSize, letterSpacing = 0, lineHeight } = theme.type.section;
  const step = titleStep(nameWidth + SLACK, room - CHEVRON);
  const size = { fontSize: fontSize * step, letterSpacing: letterSpacing * step, lineHeight: lineHeight * step };
  const fits = lineWidth > 0 && lineWidth <= room;
  const words = (
    <>
      <View style={styles.name}>
        <Text numberOfLines={1} style={[styles.shrink, size]} variant="section">
          {stop}
        </Text>
        {onPress ? <Icon color={theme.color.link} ios="chevron.down" md="keyboard_arrow_down" scaleWithText size={17} weight="semibold" /> : null}
      </View>
      {line && (!oneRow || fits) ? (
        <Text maxFontSizeMultiplier={LINE_GROWTH} numberOfLines={oneRow ? 1 : undefined} style={[face(theme, 'semibold'), styles.line]} tabular testID="next-line" tone="now" variant="secondary">
          {line.text}
        </Text>
      ) : null}
    </>
  );
  return (
    <View onLayout={(event) => setRoom(event.nativeEvent.layout.width)} style={style} testID="stop-title">
      <Measured onWidth={setNameWidth} testID="stop-name-width">
        <Text variant="section">{stop}</Text>
      </Measured>
      {line ? (
        <Measured onWidth={setLineWidth} testID="next-line-width">
          <Text maxFontSizeMultiplier={LINE_GROWTH} style={face(theme, 'semibold')} tabular variant="secondary">
            {line.text}
          </Text>
        </Measured>
      ) : null}
      {onPress ? (
        <PressableScale accessibilityHint="New stop and earlier stops" accessibilityLabel={[stop, line?.spoken].filter(Boolean).join('. ')} accessibilityRole="button" onPress={onPress} style={styles.press}>
          {words}
        </PressableScale>
      ) : (
        <View accessibilityRole="header" style={styles.press}>
          {words}
        </View>
      )}
    </View>
  );
}

/** Back, the stop, and the way to a name. Without `children` the title is further down the page (largest text). */
export function HeadcountTop({ children, onBack, onFind }: { children?: ReactNode; onBack: () => void; onFind?: () => void }) {
  return (
    <View style={styles.top}>
      <RoundButton accessibilityLabel="Back" icon={{ ios: 'chevron.left', md: 'arrow_back' }} iconSize={20} onPress={onBack} />
      {children ?? <View style={styles.grow} />}
      {onFind ? <RoundButton accessibilityLabel="Find a name" icon={{ ios: 'magnifyingglass', md: 'search' }} iconSize={22} onPress={onFind} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  line: { marginTop: -1 },
  name: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  press: { justifyContent: 'center', minHeight: 50 },
  shrink: { flexShrink: 1 },
  top: { alignItems: 'center', flexDirection: 'row', gap: space.md + 2, minHeight: 50 },
});
