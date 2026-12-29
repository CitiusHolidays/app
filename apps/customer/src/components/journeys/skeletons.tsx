import { SkeletonLine as Line, SkeletonPulse as Pulse, space, useAppTheme, useLargeText } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { nameStyle } from './name-style';
import { windowSizes } from './sizes';
import { TripWindow, WallWindow } from './trip-window';

/**
 * Journeys while the first answer is on its way: the real windows, shut, and bars where the words
 * go, each the height of the line it stands for, so nothing moves when the trips land. The title
 * and date above are real. The bars breathe while a slow answer is on its way.
 */
export function RailSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  return (
    <View accessibilityLabel={label} accessible style={styles.rail} testID="rail-skeleton">
      <TripWindow size="large" style={{ marginLeft: -sizes.outset }} unit={sizes.unit} up={0} />
      <WallWindow size="large" />
      <Pulse>
        <View style={[styles.words, { marginLeft: theme.frame, marginTop: -sizes.words }]}>
          <Line style={nameStyle(theme, 48, 1)} variant="hero" width={176} />
          <Line variant="bodyStrong" width={122} />
          <Line variant="secondary" width={236} />
        </View>
        {sizes.nextNamed ? (
          <View style={[styles.next, { left: sizes.pitch + theme.frame, top: sizes.height - sizes.words + space.sm }]}>
            <Line style={nameStyle(theme, 27, 1)} variant="hero" width={76} />
            <Line variant="label" width={86} />
          </View>
        ) : null}
      </Pulse>
    </View>
  );
}

const styles = StyleSheet.create({
  next: { position: 'absolute' },
  rail: { overflow: 'hidden' },
  words: { minHeight: 102, paddingBottom: space.sm + 1 },
});
