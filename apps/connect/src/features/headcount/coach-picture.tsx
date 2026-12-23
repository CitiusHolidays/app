import { useAppTheme } from '@citius/ui';
import { Image } from 'expo-image';
import { memo } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';

import { barsBox, barWorth, type CoachArt, coachLayers, coachLength, coachWords, drawnAsBars, layoutBars } from './coach-picture-layout';

/** 480 px across, so sharp up to 134 pt at 3.5x. The size of each file is beside it. */
const ART: Record<CoachArt, number> = {
  end: require('@/assets/images/coach/coach-end.webp'), // 480 x 384, 11 KB
  last1: require('@/assets/images/coach/coach-last-1.webp'), // 480 x 228, 19 KB
  last2: require('@/assets/images/coach/coach-last-2.webp'), // 480 x 228, 20 KB
  last3: require('@/assets/images/coach/coach-last-3.webp'), // 480 x 228, 22 KB
  last4: require('@/assets/images/coach/coach-last-4.webp'), // 480 x 228, 22 KB
  last5: require('@/assets/images/coach/coach-last-5.webp'), // 480 x 228, 22 KB
  last6: require('@/assets/images/coach/coach-last-6.webp'), // 480 x 228, 21 KB
  lit: require('@/assets/images/coach/coach-lit.webp'), // 480 x 1344, 36 KB
  seats: require('@/assets/images/coach/coach-seats.webp'), // 480 x 1344, 117 KB
  shell: require('@/assets/images/coach/coach-shell.webp'), // 480 x 1344, 32 KB
};

const BAR_CORNER = 4;
/** The most bars a box holds before each stands for more people. */
const MOST_BARS = { lying: 30, standing: 20 };

export interface CoachPictureProps {
  /** Travellers marked here. */
  here: number;
  /** Travellers in the group: one seat each up to 42, bars above. */
  total: number;
  /** Points across the coach (its short side). Its length follows: `coachLength(total, width)`. */
  width: number;
  /** On its side, front to the left. */
  lying?: boolean;
  /** People with no coach: "No bus", or a trip with no batches. Always bars. */
  noCoach?: boolean;
  /** The box bars fill, when it is not about the coach's own. */
  bars?: { height: number; width: number };
  /** Travellers per bar: `barWorth` of every group on the screen drawn as bars. Show `barWords(per)` under them. */
  per?: number;
  /** Inside a button or link that already says the count: a screen reader hears nothing from the picture. */
  silent?: boolean;
}

/** Each picture keeps its size at every count, so the phone decodes it once; only its window moves. */
const Coach = memo(function Coach({ here, lying, total, width }: { here: number; lying: boolean; total: number; width: number }) {
  const across = PixelRatio.roundToNearestPixel(width);
  const length = PixelRatio.roundToNearestPixel(coachLength(total, across));
  const drawing = (
    <View style={[{ height: length, width: across }, lying ? [styles.lying, { transform: [{ translateY: across }, { rotate: '-90deg' }] }] : null]}>
      {coachLayers({ here, total }, across, PixelRatio.roundToNearestPixel).map(({ art, image, key, window }) => (
        <View key={key} style={[styles.window, window]} testID={`coach-${key}`}>
          <Image
            contentFit="fill"
            source={ART[art]}
            style={{ height: image.height, left: image.left - window.left, position: 'absolute', top: image.top - window.top, width: image.width }}
          />
        </View>
      ))}
    </View>
  );
  return lying ? <View style={{ height: across, width: length }}>{drawing}</View> : drawing;
});

const Bars = memo(function Bars({ height, here, lying, per, total, width }: { height: number; here: number; lying: boolean; per: number; total: number; width: number }) {
  const { lamp, onNavyOff } = useAppTheme().color;
  const { bars, gap, thickness } = layoutBars({ here, total }, per, lying ? width : height, lying);
  const corner = Math.min(BAR_CORNER, thickness / 2);
  return (
    <View style={[lying ? styles.across : styles.stacked, { gap, height, width }]}>
      {bars.map(({ before, length, lit }) => (
        <View
          key={before}
          style={[styles.bar, { backgroundColor: onNavyOff, borderRadius: corner }, lying ? { height: height * length, width: thickness } : { height: thickness, width: width * length }]}
          testID="coach-bar"
        >
          {lit > 0 ? <View style={[{ backgroundColor: lamp }, lying ? { height: `${lit * 100}%` } : { height: '100%', width: `${lit * 100}%` }]} testID="coach-bar-lit" /> : null}
        </View>
      ))}
    </View>
  );
});

/**
 * How many of a group are here, for a navy panel: a coach seen from above with one seat each, up to
 * 42, or plain bars. Seats and bars light from the front, so they say how many and never who. A mark
 * lights its seat at once, as every mark on the headcount does (R8).
 */
export const CoachPicture = memo(function CoachPicture({
  bars,
  here,
  total,
  lying = false,
  noCoach = false,
  per = barWorth([total], lying ? MOST_BARS.lying : MOST_BARS.standing),
  silent = false,
  width,
}: CoachPictureProps) {
  const words = silent
    ? ({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const)
    : ({ accessibilityLabel: coachWords({ here, total }), accessibilityRole: 'image', accessible: true } as const);
  return (
    <View {...words} style={styles.picture}>
      {drawnAsBars(total, noCoach) ? (
        <Bars {...(bars ?? barsBox(width, lying))} here={here} lying={lying} per={per} total={total} />
      ) : (
        <Coach here={here} lying={lying} total={total} width={width} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  across: { alignItems: 'flex-end', flexDirection: 'row' },
  bar: { justifyContent: 'flex-end', overflow: 'hidden' },
  lying: { transformOrigin: 'top left' },
  // As big as what it holds, in a row or a column of any alignment.
  picture: { alignSelf: 'center', flexShrink: 0 },
  stacked: { alignItems: 'flex-start' },
  window: { overflow: 'hidden', position: 'absolute' },
});
