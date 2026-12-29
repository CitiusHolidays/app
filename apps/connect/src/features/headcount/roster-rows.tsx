import { Avatar, PressableScale, REST_OF_ROW, space, Text, useAppTheme, WrappingTitle } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MarkShape } from '@/components/shapes';
import { useLargeText } from '@/lib/large-text';

import { type BusTally, type Meter as MeterValue, rosterCaption } from './roster-groups';

/**
 * The Trip tab's bus captions, and the rows of an announcement's "who has seen it": each row's state
 * is a shape at the thumb's edge (pick 19), a filled check or a dashed ring. Rows stay 44pt and up.
 */

/**
 * A bus's caption above its rows on the Trip tab's roster, one quiet line (mockup A: "B01 · 160
 * travellers · 9 here"). The bus's departure window and passport note are heard, not drawn: the one
 * line stays one line. Without a meter (today's count not read yet) it says how many travel instead,
 * so it never shows a false 0. At large text the line may wrap.
 */
export const BusCaption = memo(function BusCaption({ meter, note, tally, window }: { meter: MeterValue | null; note?: string | null; tally: BusTally; window?: string | null }) {
  const large = useLargeText();
  const line = rosterCaption(tally, meter);
  return (
    <View accessibilityLabel={[line, window, note].filter(Boolean).join(', ')} accessibilityRole="header" accessible style={styles.caption}>
      <Text numberOfLines={large ? undefined : 1} tabular tone={meter?.tone === 'all' ? 'success' : 'quiet'} variant="label">
        {line}
      </Text>
    </View>
  );
});

/**
 * A row to mark (an announcement's "who has seen it"): the name with its
 * state in words under it, and the state as a shape at the thumb's edge. A checkbox to screen
 * readers. `animate` cross-fades the shape, for a list marked now and then (R8, F13).
 */
export function MarkRow({
  animate = false,
  here,
  last,
  name,
  onPress,
  status,
}: {
  animate?: boolean;
  here: boolean;
  last: boolean;
  name: string;
  onPress: () => void;
  /** The state in words ("Here · Adult", "Not yet"), in success when `here`. */
  status: string;
}) {
  const theme = useAppTheme();
  const large = useLargeText();
  const edge = { borderBottomColor: theme.color.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth };
  const words = (
    <View style={large ? styles.textStacked : styles.text}>
      <WrappingTitle numberOfLines={large ? undefined : 2}>{name}</WrappingTitle>
      <Text numberOfLines={large ? undefined : 1} tone={here ? 'success' : 'quiet'} variant="secondary">
        {status}
      </Text>
    </View>
  );
  const mark = <MarkShape animate={animate} here={here} size={30} />;
  return (
    <PressableScale accessibilityLabel={name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      {large ? (
        // Large text: the face and the mark share the top line, and the name has the whole width under
        // them, so a long name wraps between words ("Aanya / Testguest") instead of being cut.
        <View style={[styles.stacked, edge]}>
          <View style={styles.stackedTop}>
            <Avatar name={name} />
            {mark}
          </View>
          {words}
        </View>
      ) : (
        <View style={[styles.row, edge]}>
          <Avatar name={name} />
          {words}
          {mark}
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  caption: { paddingBottom: space.sm, paddingHorizontal: space.xs, paddingTop: space.xl - 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 64, paddingVertical: space.md },
  stacked: { gap: space.sm, minHeight: 64, paddingVertical: space.md },
  stackedTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  text: { ...REST_OF_ROW, gap: 2 },
  textStacked: { gap: 2 },
});
