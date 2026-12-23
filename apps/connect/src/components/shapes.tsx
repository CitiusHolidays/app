import { CSS_EASE_OUT, Icon, motion, useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { round } from '@/lib/round';

/**
 * State by shape, not by colour alone (board pick 19): a filled check for done, a dashed ring for
 * not yet, and a traveller's seat, lit or unlit.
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

const SEAT_OFF = require('@/assets/images/coach/seat-off.webp'); // 120 x 165, one seat of the coach picture
const SEAT_ON = require('@/assets/images/coach/seat-on.webp'); // 120 x 165
/** A seat is longer than it is wide, as in the coach picture. */
const SEAT_LENGTH = 1.38;

/**
 * Here or not, as one seat of the coach picture, lit or unlit: a traveller's row beside the coach.
 * Both pictures stay mounted, as in `MarkShape`, and the swap is instant. It says nothing by itself:
 * the row is the checkbox.
 */
export function SeatMark({ here, size = 29 }: { here: boolean; size?: number }) {
  const theme = useAppTheme();
  const box = { height: size * SEAT_LENGTH, width: size };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.seat, box, { borderRadius: theme.radius.small }]}>
      <Image contentFit="fill" source={SEAT_OFF} style={box} />
      <Image contentFit="fill" source={SEAT_ON} style={[styles.fill, { opacity: here ? 1 : 0 }]} testID="seat-lit" />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  seat: { overflow: 'hidden' },
});
