import { Icon, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import type { Meter as MeterValue } from '@/features/headcount/roster-groups';

/**
 * State by shape, not by colour alone (board pick 19): a filled check for done, a dashed ring for
 * not yet, a turning ring for the one in progress, and a three-segment meter (pick 22) for a group.
 */

/** The marked and not-marked fade: quick, on the UI thread, and nothing moves. */
const SHAPE_FADE = { transitionDuration: 140, transitionProperty: 'opacity', transitionTimingFunction: 'ease-out' } as const;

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

/** The step in progress (pick 19's spinner): a ring with a gap that turns. Still under reduced motion. */
export function ActiveRing({ size = 28 }: { size?: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      <View style={[styles.fill, { borderColor: theme.color.track, borderRadius: size / 2, borderWidth: 2.5 }]} />
      <Animated.View
        style={[
          styles.fill,
          {
            animationDuration: 1100,
            animationIterationCount: 'infinite',
            animationName: SPIN,
            animationPlayState: reduced ? 'paused' : 'running',
            animationTimingFunction: 'linear',
            borderColor: theme.color.accent,
            borderLeftColor: 'transparent',
            borderBottomColor: 'transparent',
            borderRadius: size / 2,
            borderWidth: 2.5,
          },
        ]}
      />
    </View>
  );
}

const SPIN = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };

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

/**
 * A traveller's last three stops today, as a meter (pick 22): a lit bar for each stop they were
 * marked at, an unlit one for each they were not, and a short stub for a stop the day has not had.
 * `trail` is `stopTrail`'s string, oldest first.
 */
/** The meter's places, oldest stop first. */
const TRAIL_SLOTS = ['earlier', 'before', 'latest'] as const;

export function TrailMeter({ trail }: { trail: string }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.meter}>
      {TRAIL_SLOTS.slice(0, trail.length).map((slot, index) => {
        const mark = trail[index];
        return (
        <View
          key={slot}
          style={{
            backgroundColor: mark === '1' ? theme.color.success : theme.color.tickOff,
            borderRadius: 2,
            height: mark === '·' ? 4 : 13,
            width: 5,
          }}
        />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  meter: { alignItems: 'flex-end', flexDirection: 'row', gap: 2, height: 13 },
});
