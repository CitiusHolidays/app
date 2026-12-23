import { CSS_EASE_OUT, Icon, motion, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Meter as MeterValue } from '@/features/headcount/roster-groups';
import { TICK_CORNER } from '@/features/headcount/tick-layout';
import { round } from '@/lib/round';

/**
 * State by shape, not by colour alone (board pick 19): a filled check for done, a dashed ring for
 * not yet, and a three-segment meter (pick 22) for a group.
 */

/** The marked and not-marked fade, where marking is occasional: quick, on the UI thread, nothing moves. */
const SHAPE_FADE = { transitionDuration: motion.colorChange, transitionProperty: 'opacity', transitionTimingFunction: CSS_EASE_OUT } as const;

/**
 * Here or not marked yet: a filled check or a dashed ring of the same size. Both stay mounted and
 * swap by opacity, so a recycled row does not replay anything. The swap is instant by default: the
 * headcount marks a traveller 100+ times a tour day, and its feedback is the press and the tick
 * buzz (R8). `animate` cross-fades it, for screens where a mark changes now and then (a trip's steps).
 */
export function MarkShape({ animate = false, here, size = 28 }: { animate?: boolean; here: boolean; size?: number }) {
  const theme = useAppTheme();
  const disc = round(size);
  const fade = animate ? SHAPE_FADE : null;
  return (
    <View importantForAccessibility="no-hide-descendants" style={disc}>
      <Animated.View
        style={[styles.fill, disc, { borderColor: theme.color.pending, borderStyle: 'dashed', borderWidth: 1.5, opacity: here ? 0 : 1 }, fade]}
        testID="mark-ring"
      />
      <Animated.View style={[styles.fill, styles.center, disc, { backgroundColor: theme.color.success, opacity: here ? 1 : 0 }, fade]} testID="mark-check">
        <Icon color={theme.color.raised} ios="checkmark" md="check" size={Math.round(size * 0.5)} />
      </Animated.View>
    </View>
  );
}

/**
 * A group's three-segment meter: none lit, some, most, all. Lit segments take the link colour, and all
 * three turn success when everyone is here; the count beside it says the same in words.
 */
export function Meter({ meter, size = 'regular' }: { meter: MeterValue; size?: 'regular' | 'small' }) {
  const theme = useAppTheme();
  const height = size === 'small' ? 10 : 13;
  const width = size === 'small' ? 4 : 5;
  const lit = meter.tone === 'all' ? theme.color.success : theme.color.link;
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.meter}>
      {[0, 1, 2].map((index) => (
        <View
          key={index}
          style={{ backgroundColor: index < meter.lit ? lit : theme.color.tickOff, borderRadius: TICK_CORNER, height, width }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  meter: { alignItems: 'flex-end', flexDirection: 'row', gap: 2, height: 13 },
});
