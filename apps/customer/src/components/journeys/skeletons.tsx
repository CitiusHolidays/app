import { SkeletonLine as Line, SkeletonPill as Pill, SkeletonPulse as Pulse, space, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { cardSizes } from './sizes';

/**
 * Journeys' first rail while the first answer is on its way (board pick 31): the lead card at
 * its real size with the timing, name, group and dates on its foot, and the next card's edge, so
 * nothing moves when the trips land. The title and date above it are real text and stay put. The
 * bars breathe while a 3G answer is on its way. A photo-shaped block in the theme's skeleton
 * colours on paper (the night layer only in dark mode, where the photo's ground is already dark).
 */
export function RailSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  const { fontScale, height, width } = useWindowDimensions();
  const sizes = cardSizes(width - theme.frame * 2, height, fontScale);
  const dark = theme.scheme === 'dark';
  const block = { backgroundColor: dark ? theme.color.photoBase : theme.color.track, borderRadius: theme.radius.hero, height: sizes.rail };
  return (
    <View style={[styles.rail, { paddingLeft: theme.frame }]}>
      <View accessibilityLabel={label} accessible style={[styles.card, block, { width: sizes.peek }]} testID="rail-skeleton">
        <Pulse>
          <View style={{ gap: space.xs + 2 }}>
            <Pill dark={dark} width={130} />
            <Line dark={dark} variant="poster" width="60%" />
            <Line dark={dark} variant="mono" width="50%" />
            <Line dark={dark} variant="secondary" width="70%" />
          </View>
        </Pulse>
      </View>
      <View style={[block, { width: sizes.peek }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { justifyContent: 'flex-end', padding: space.lg + 4 },
  rail: { flexDirection: 'row', gap: space.md, overflow: 'hidden', paddingBottom: space.lg },
});
