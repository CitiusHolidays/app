import { SkeletonLine as Line, SkeletonPill as Pill, SkeletonPulse as Pulse, space, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { cardSizes } from './sizes';

/**
 * Journeys' first rail while the first answer is on its way (board pick 31): the lead card at
 * its real size with the timing, name, group and dates on its foot, and the next card's edge, so
 * nothing moves when the trips land. The title and date above it are real text and stay put. The
 * bars breathe while a 3G answer is on its way. A photo-shaped block in the pale fill,
 * day and night: the photo's own navy is the page's colour at night, so a card in it would not show.
 */
export function RailSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  const { fontScale, height, width } = useWindowDimensions();
  const sizes = cardSizes(width - theme.frame * 2, height, fontScale);
  const block = { backgroundColor: theme.color.fill, borderRadius: theme.radius.card, height: sizes.rail };
  return (
    <View style={[styles.rail, { paddingLeft: theme.frame }]}>
      <View accessibilityLabel={label} accessible style={[styles.card, block, { width: sizes.peek }]} testID="rail-skeleton">
        <Pulse>
          <View style={{ gap: space.xs + 2 }}>
            <Pill width={130} />
            <Line variant="display" width="60%" />
            <Line variant="meta" width="50%" />
            <Line variant="secondary" width="70%" />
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
