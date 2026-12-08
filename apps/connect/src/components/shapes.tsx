import { Icon, motion, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Meter as MeterValue } from '@/features/headcount/roster-groups';

/**
 * State by shape, not by colour alone (board pick 19): a filled check for done, a dashed ring for
 * not yet, and a three-segment meter (pick 22) for a group.
 */

/** The marked and not-marked fade: quick, on the UI thread, and nothing moves. */
const SHAPE_FADE = { transitionDuration: motion.shipped.markFade, transitionProperty: 'opacity', transitionTimingFunction: 'ease-out' } as const;

/**
 * Here or not marked yet: a filled check or a dashed ring of the same size. Both stay mounted and
 * cross-fade, so a tap changes two opacities on the UI thread and a recycled row does not replay.
 */
export function MarkShape({ here, size = 28 }: { here: boolean; size?: number }) {
  const theme = useAppTheme();
  const round = { borderRadius: size / 2, height: size, width: size };
  return (
    <View importantForAccessibility="no-hide-descendants" style={round}>
      <Animated.View
        style={[styles.fill, round, { borderColor: theme.color.pending, borderStyle: 'dashed', borderWidth: 1.5, opacity: here ? 0 : 1, ...SHAPE_FADE }]}
      />
      <Animated.View style={[styles.fill, styles.center, round, { backgroundColor: theme.color.success, opacity: here ? 1 : 0, ...SHAPE_FADE }]}>
        <Icon color={theme.color.card} ios="checkmark" md="check" size={Math.round(size * 0.5)} />
      </Animated.View>
    </View>
  );
}

/**
 * A group's three-segment meter: none lit, some, most, all. Lit segments take the accent, and all
 * three turn success when everyone is here; the count beside it says the same in words.
 */
export function Meter({ meter, size = 'regular' }: { meter: MeterValue; size?: 'regular' | 'small' }) {
  const theme = useAppTheme();
  const height = size === 'small' ? 10 : 13;
  const width = size === 'small' ? 4 : 5;
  const lit = meter.tone === 'all' ? theme.color.success : theme.color.accent;
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.meter}>
      {[0, 1, 2].map((index) => (
        <View
          key={index}
          style={{ backgroundColor: index < meter.lit ? lit : theme.color.tickOff, borderRadius: 2, height, width }}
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
